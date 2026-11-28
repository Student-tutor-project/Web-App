// Route 1: SEAB's digital results (.opencert from MySkillsFuture). The file's signature is checked
// against the issuer's record on Ethereum and the OpenCerts registry, so any edit fails. The file
// is checked in memory and never stored.
import { verify, isValid, getOpencertsRegistryVerifierFragment } from "npm:@govtechsg/opencerts-verify@3.1.3";
import { getData, utils } from "npm:@govtechsg/open-attestation@6.9.7";

const SEAB = /Singapore Examinations|SEAB|Ministry of Education/i;

export type OpenCertResult =
  | { ok: true; name: string; title: string; data: unknown }
  | { ok: false; reason: string };

export async function checkOpenCert(doc: unknown): Promise<OpenCertResult> {
  // Optional: PROVIDER_API_KEY / PROVIDER_ENDPOINT_TYPE secrets pick the Ethereum provider
  // (oa-verify falls back to a shared public key, which is rate limited).
  const fragments = await verify({ network: "homestead" })(doc as never);
  if (!isValid(fragments)) return { ok: false, reason: "This file didn't pass the check. It may have been changed, or it isn't an official results file." };

  const registry = getOpencertsRegistryVerifierFragment(fragments) as { data?: unknown };
  const issuers = ([] as { name?: string; status?: string }[]).concat((registry?.data ?? []) as never);
  if (!issuers.some((i) => i.status === "VALID" && SEAB.test(i.name ?? ""))) {
    return { ok: false, reason: "This certificate is real, but it wasn't issued by SEAB. Upload your O, N or A-Level results from MySkillsFuture." };
  }

  const data = utils.isWrappedV2Document(doc as never) ? getData(doc as never) : (doc as { credentialSubject?: unknown }).credentialSubject ?? doc;
  const d = data as Record<string, any>;
  const name = d?.recipient?.name ?? d?.name ?? "";
  const title = [d?.name, d?.description, d?.qualificationLevel?.[0]?.description].filter(Boolean).join(" ");
  if (!name) return { ok: false, reason: "We couldn't find a name on this file. Our team will check it by hand." };
  return { ok: true, name, title, data };
}
