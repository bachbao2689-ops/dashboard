const phaseIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const approvalErrors = new Map([
  ['phase_approval_missing', [404, 'Phase not found']],
  ['phase_approval_forbidden', [403, 'Only phase PIC or parent managers can approve a gate']],
  ['phase_approval_stale', [409, 'Phase changed. Refresh before approving.']],
  ['phase_approval_closed', [409, 'Phase is already closed']],
  ['phase_approval_order', [409, 'Previous phases must be completed first']],
  ['phase_approval_gate', [409, 'Complete all tasks or at least 80% of the gate checklist']],
]);

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function approvePhase(db, actorId, phaseId, expectedVersion) {
  if (!Number.isSafeInteger(actorId)) throw requestError(401, 'Authentication required');
  if (typeof phaseId !== 'string' || !phaseIdPattern.test(phaseId)) {
    throw requestError(400, 'Invalid phase ID');
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > 2_147_483_647) {
    throw requestError(400, 'Invalid phase version');
  }

  try {
    const result = await db.prepare(`
      INSERT INTO phase_approval_outbox (phase_id, expected_version, actor_id, next_phase_id)
      VALUES (?1, ?2, ?3, (
        SELECT next.id
        FROM workflow_phases current
        JOIN workflow_phases next ON next.workflow_id = current.workflow_id
        WHERE current.id = ?1 AND next.position > current.position
          AND next.status NOT IN ('completed', 'cancelled')
        ORDER BY next.position
        LIMIT 1
      ))
      RETURNING next_phase_id
    `).bind(phaseId.toLowerCase(), expectedVersion, actorId).first();

    return { phaseId: result.next_phase_id };
  } catch (error) {
    // D1 can wrap a SQLite trigger error as the cause of the binding error.
    const detail = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
    for (const [code, [status, message]] of approvalErrors) {
      if (detail.includes(code)) throw requestError(status, message);
    }
    throw error;
  }
}
