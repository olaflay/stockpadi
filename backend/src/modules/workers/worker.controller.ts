import { authenticateRequest } from "../../middleware/authenticate.js";
import { resolveAccountContext } from "../accounts/account-context.js";
import { supabaseAdmin, supabaseForAccessToken } from "../../shared/supabase/client.js";
import { parseAuditExportRequest, parseAuditQueryParams, parseWorkerRequest } from "./worker.schema.js";
import { executeWorkerOperation, exportStaffAudit, getStaffAudit, getStaffMember, listStaff } from "./worker.service.js";

export async function handleWorkerList(request: globalThis.Request) {
  const auth = await authenticateRequest(request);
  const context = await resolveAccountContext(supabaseAdmin(), auth.user, { allowPendingOwner: true });
  return listStaff(context, supabaseAdmin());
}

export async function handleWorkerMember(request: globalThis.Request, userId: string) {
  const auth = await authenticateRequest(request);
  const context = await resolveAccountContext(supabaseAdmin(), auth.user, { allowPendingOwner: true });
  return getStaffMember(context, userId, supabaseAdmin());
}

export async function handleWorkerAudit(request: globalThis.Request) {
  const auth = await authenticateRequest(request);
  const context = await resolveAccountContext(supabaseAdmin(), auth.user, { allowPendingOwner: true });
  const filters = parseAuditQueryParams(new URL(request.url).searchParams);
  return getStaffAudit(context, supabaseForAccessToken(auth.accessToken), filters);
}

export async function handleWorkerAuditExport(request: globalThis.Request, body: unknown) {
  const auth = await authenticateRequest(request);
  const context = await resolveAccountContext(supabaseAdmin(), auth.user, { allowPendingOwner: true });
  const parsed = parseAuditExportRequest(body);
  return exportStaffAudit(context, parsed, supabaseForAccessToken(auth.accessToken), supabaseAdmin());
}

export async function handleWorkerRequest(request: globalThis.Request, body: unknown) {
  const auth = await authenticateRequest(request);
  const context = await resolveAccountContext(supabaseAdmin(), auth.user, { allowPendingOwner: true });
  return executeWorkerOperation(context, parseWorkerRequest(body));
}
