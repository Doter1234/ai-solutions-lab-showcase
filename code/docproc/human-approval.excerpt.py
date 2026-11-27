# Excerpt from AI Document Processor: only a person decides on a document.

# --- api.py: the assistant channel is refused for every decision endpoint (403) ---

def person_only(request: Request) -> None:
    if request.headers.get(CHANNEL_HEADER, "").strip().lower() == ASSISTANT_CHANNEL:
        raise HTTPException(403, "Это решение принимает человек на экране проверки, а не ассистент")


PersonOnly = Depends(person_only)


# --- api.py: approval re-runs the checks; any error blocks it; the reviewer is recorded ---

@router.post(
    "/documents/{doc_id}/approve",
    response_model=DocumentDetail,
    response_model_by_alias=True,
    dependencies=[PersonOnly],
)
def approve(
    doc_id: uuid.UUID, body: Decision, operator: Writer, db: Db, checker: CheckerDep
) -> Any:
    """A person confirms the fields. Checks run again first (a duplicate may have appeared):
    any error blocks the approval."""
    with db.session() as s:
        doc = for_review(s, doc_id, body.version)
        fields = DocumentFields.model_validate(doc.fields or {})
        issues = checker.issues(s, doc.id, fields)
        errors = [i for i in issues if i["severity"] == "error"]
        if errors:
            doc.issues = issues
            s.flush()
            s.refresh(doc)
            return JSONResponse(
                {
                    "detail": "Есть ошибки — утвердить нельзя: "
                    + "; ".join(i["message"] for i in errors[:5]),
                    "document": detail(s, doc).model_dump(mode="json", by_alias=True),
                },
                status_code=422,
            )
        doc.issues = issues
        doc.status = DocumentStatus.APPROVED
        doc.reviewed_by = operator.email
        doc.reviewed_at = datetime.now(UTC)
        add_event(s, doc.id, operator.email, "approved", {"warnings": [i["code"] for i in issues]})
        s.flush()
        s.refresh(doc)
        return detail(s, doc)




# --- models.py: the database itself refuses an approved document without a reviewer ---


    __table_args__ = (
        Index("documents_status_created_idx", "status", "created_at"),
        # Only a person can approve: an approved document always names its reviewer.
        CheckConstraint(
            "status <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="documents_approved_by_person",
        ),
    )
