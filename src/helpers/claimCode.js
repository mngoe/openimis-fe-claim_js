import { DEFAULT } from "../constants";

// Claim numbering (D34): the backend allocates codes as `<HF code>.<program code>.<6-digit sequence>`
// for new claims outside the manually numbered programs (Chèque Santé by default).
// Frontend settings (they must match the backend `claim_code_numbering` settings):
// - claimForm.autoGenerateClaimCode: enables the automatic numbering in the claim form
// - claimForm.manualClaimCodeProgramCodes: codes of the programs whose claim code stays manual

export const getManualClaimCodeProgramCodes = (modulesManager) =>
  (
    modulesManager?.getConf(
      "fe-claim",
      "claimForm.manualClaimCodeProgramCodes",
      DEFAULT.MANUAL_CLAIM_CODE_PROGRAM_CODES,
    ) ?? []
  ).map((code) => `${code}`.trim().toUpperCase());

export const isManualClaimCodeProgram = (modulesManager, program) =>
  !!program && getManualClaimCodeProgramCodes(modulesManager).includes((program.code || "").trim().toUpperCase());

// The program is required on a claim and its code is part of the generated number, so until a program
// is picked the form stays in manual-code mode. Restored claims keep their manual code, and existing
// claims (with a uuid) never get a new code.
export const shouldAutoGenerateClaimCode = (modulesManager, claim) =>
  !!modulesManager?.getConf("fe-claim", "claimForm.autoGenerateClaimCode", DEFAULT.AUTOGENERATE_CLAIM_CODE) &&
  !!claim?.program &&
  !claim?.uuid &&
  !claim?.restore?.uuid &&
  !isManualClaimCodeProgram(modulesManager, claim.program);
