"""Proposed changes and a person's decision on them.

A write tool never changes anything: it stores an `Action` with a plain-words summary. A person
with the operator role confirms or rejects it outside the model's reach (the admin panel). On
confirmation the change runs with *that person's* token, so the Hub's own roles and journal
apply, and the journal here records who proposed and who confirmed.

Exactly-once decision: the action row is locked (`FOR UPDATE`) and moved out of `pending` in
one transaction, so two simultaneous confirmations cannot both run the change.
"""

# Excerpt: decide() — a person confirms or rejects an action proposed by the assistant.

async def decide(
    services: Services,
    action_id: uuid.UUID,
    *,
    operator: Operator,
    token: str,
    approve: bool,
    reason: str | None = None,
    channel: str = "admin",
) -> Action:
    if not operator.can(Role.OPERATOR):
        raise ActionForbidden("Подтверждать и отклонять действия может оператор или администратор")

    executor: Executor | None = None
    async with services.sessions() as session, session.begin():
        action = await session.get(Action, action_id, with_for_update=True)
        if action is None:
            raise ActionNotFound(str(action_id))
        if action.status != ActionStatus.PENDING:
            # Detached, so the rollback on the way out does not expire what the caller shows.
            session.expunge(action)
            raise ActionConflict(f"Действие уже в статусе «{action.status}»", action)

        now = now_utc()
        journal_args = action.arguments

        def entry(outcome: str, message: str | None) -> None:
            session.add(
                journal_entry(
                    event=JournalEvent.DECISION,
                    channel=channel,
                    actor=operator,
                    tool=action.tool,
                    arguments=journal_args,
                    outcome=outcome,
                    message=message,
                    action_id=action.id,
                )
            )

        if action.expires_at <= now:
            action.status = ActionStatus.EXPIRED
            action.finished_at = now
            entry(JournalOutcome.EXPIRED, "Срок подтверждения истёк")
            expired = action
        else:
            expired = None
            action.decided_by_id = operator.id
            action.decided_by_email = operator.email
            action.decided_at = now
            if not approve:
                action.status = ActionStatus.REJECTED
                action.reject_reason = reason
                action.finished_at = now
                entry(JournalOutcome.REJECTED, reason)
                return action
            executor = EXECUTORS.get(action.tool)
            if executor is None:  # an action of a tool this version no longer has
                action.status = ActionStatus.FAILED
                action.error = f"Неизвестное действие {action.tool}"
                action.finished_at = now
                entry(JournalOutcome.FAILED, action.error)
                return action
            if executor.in_transaction:
                ctx = ExecContext(services, operator, token, action, session)
                action.result = await executor.run(ctx)
                action.status = ActionStatus.EXECUTED
                action.finished_at = now_utc()
                entry(JournalOutcome.EXECUTED, None)
                return action
            action.status = ActionStatus.EXECUTING
    if expired is not None:
        raise ActionConflict("Срок подтверждения истёк — попросите ассистента заново", expired)

    # An external change, after the decision is committed: a second confirmation already sees
    # "executing" and cannot run it again.
    if executor is None:  # unreachable: every other path returned or raised above
        raise RuntimeError("no executor for an executing action")
    try:
        result = await executor.run(ExecContext(services, operator, token, action, None))
        status, outcome, error = ActionStatus.EXECUTED, JournalOutcome.EXECUTED, None
    except HubError as e:
        result, status, outcome, error = None, ActionStatus.FAILED, JournalOutcome.FAILED, e.message
    async with services.sessions() as session, session.begin():
        fresh = await session.get(Action, action.id, with_for_update=True)
        if fresh is None:  # actions are never deleted
            raise ActionNotFound(str(action.id))
        fresh.status = status
        fresh.result = result
        fresh.error = error
        fresh.finished_at = now_utc()
        session.add(
            journal_entry(
                event=JournalEvent.DECISION,
                channel=channel,
                actor=operator,
                tool=fresh.tool,
                arguments=fresh.arguments,
                outcome=outcome,
                message=error,
                action_id=fresh.id,
            )
        )
    return fresh
