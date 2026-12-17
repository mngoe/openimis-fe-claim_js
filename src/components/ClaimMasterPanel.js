import React, { Fragment } from "react";
import { withTheme, withStyles } from "@material-ui/core/styles";
import { connect } from "react-redux";
import { injectIntl } from "react-intl";
import { bindActionCreators } from "redux";
import {
  formatMessage,
  ControlledField,
  withModulesManager,
  FormPanel,
  PublishedComponent,
  Contributions,
  AmountInput,
  TextInput,
  decodeId,
  ValidatedTextInput,
  SelectInput,
} from "@openimis/fe-core";
import { Grid } from "@material-ui/core";
import _ from "lodash";
import ClaimAdminPicker from "../pickers/ClaimAdminPicker";
import { claimedAmount, approvedAmount, auditedAmount } from "../helpers/amounts";
import {
  claimHealthFacilitySet,
  clearClaim,
  validateClaimCode,
  fetchPregnancyAge
} from "../actions";
import ClaimStatusPicker from "../pickers/ClaimStatusPicker";
import FeedbackStatusPicker from "../pickers/FeedbackStatusPicker";
import ReviewStatusPicker from "../pickers/ReviewStatusPicker";
import _debounce from "lodash/debounce";
import TdrNumberPicker from "../pickers/tdrNumberPicker";
import { shouldAutoGenerateClaimCode } from "../helpers/claimCode";
import { 
  CLAIM_DETAIL_REJECTED_STATUS, 
  DEFAULT_ADDITIONAL_DIAGNOSIS_NUMBER, 
  IN_PATIENT_STRING, 
  AUDIT_REJECTION_MOTIF, 
  AUDIT_STATUS_ADOPTED,
  AUDIT_STATUS_REJECTED,
  STATUS_REJECTED,
  STATUS_VALUATED,
  CLAIM_MISSION_STATUS_CLOSED
} from "../constants";

const CLAIM_MASTER_PANEL_CONTRIBUTION_KEY = "claim.MasterPanel";

const styles = (theme) => ({
  paper: theme.paper.paper,
  paperHeader: theme.paper.header,
  paperHeaderAction: theme.paper.action,
  item: theme.paper.item,
});

class ClaimMasterPanel extends FormPanel {
  state = {
    claimCode: null,
    claimCodeError: null,
    claimSuffix: null,
    claimPrefix: null,
    policyNumber: null
  };

  constructor(props) {
    super(props);
    this.codeMaxLength = props.modulesManager.getConf("fe-claim", "claimForm.codeMaxLength", 6);
    this.guaranteeIdMaxLength = props.modulesManager.getConf("fe-claim", "claimForm.guaranteeIdMaxLength", 50);
    this.showAdjustmentAtEnter = props.modulesManager.getConf("fe-claim", "claimForm.showAdjustmentAtEnter", false);
    this.insureePicker = props.modulesManager.getConf(
      "fe-claim",
      "claimForm.insureePicker",
      "insuree.InsureeChfIdPicker",
    );
    this.claimPrefix = props.modulesManager.getConf(
      "fe-claim",
      "claimPrex",
      1,
    );
    this.hideSecDiagnos = props.modulesManager.getConf(
      "fe-claim",
      "hideSecDiagnos",
      1,
    );
    this.isReferHFMandatory = props.modulesManager.getConf("fe-claim", "claimForm.isReferHFMandatory", false);
    this.claimTypeReferSymbol = props.modulesManager.getConf("fe-claim", "claimForm.claimTypeReferSymbol", "R");
    this.numberOfAdditionalDiagnosis = props.modulesManager.getConf(
      "fe-claim",
      "claimForm.numberOfAdditionalDiagnosis",
      DEFAULT_ADDITIONAL_DIAGNOSIS_NUMBER,
    );
    this.isExplanationMandatoryForIPD = props.modulesManager.getConf(
      "fe-claim",
      "claimForm.isExplanationMandatoryForIPD",
      false,
    );
    this.isCareTypeMandatory = props.modulesManager.getConf("fe-claim", "claimForm.isCareTypeMandatory", false);
    this.isClaimedDateFixed = props.modulesManager.getConf("fe-claim", "claimForm.isClaimedDateFixed", false);
    this.EMPTY_STRING = "";
  }

  componentDidUpdate(prevProps, prevState, snapshot) {
    if (this._componentDidUpdate(prevProps, prevState, snapshot)) return;
    if (!prevProps.isCodeValidating && this.props.isCodeValidating) {
      this.setState({ claimCodeError: null });
    } else if (prevProps.isCodeValidating && !this.props.isCodeValidating) {
      if (!this.props.isCodeValid) {
        this.setState({ claimCodeError: formatMessage(this.props.intl, "claim", "edit.claimCodeExists") });
        this.updateAttribute("codeError", true);
      } else {
        this.updateAttributes({
          code: this.state.claimCode,
          codeError: null,
        });
      }
    } else if (prevProps.fetchedPregnancyAge !== this.props.fetchedPregnancyAge && !!this.props.fetchedPregnancyAge) {
      this.updateAttribute('pregnancyAge', this.props.pregnancyAge)
    }
  }

  onChangeValue = (name, value) => {
    this.updateAttribute(name, value)
  }

  preventDoubleQuoteKeyDown = (e) => {
    if (e.key === '"') {
      e.preventDefault();
    }
  }

  preventDoubleQuotePaste = (e) => {
    const pastedText = e.clipboardData?.getData("text") ?? "";
    if (pastedText.includes('"')) {
      e.preventDefault();
    }
  }

  validateClaimCode = (v) => {
    const { edited, isRestored } = this.props;
    if (shouldAutoGenerateClaimCode(this.props.modulesManager, edited)) {
      // The backend allocates the code on save; drop any manual code typed before switching to a non-CS program.
      if (edited.code) this.updateAttribute("code", "");
      this.setState({ claimCode: null, claimCodeError: null, claimSuffix: "", claimPrefix: "", policyNumber: null });
      return;
    }
    let insureePolicies = edited?.insuree?.insureePolicies?.edges.map((edge) => edge.node) ?? [];
    var prefix;
    var suffix = v;
    var code;
    var chequeNumber;
    var programName = edited?.program ? edited?.program?.nameProgram : "";
    if (programName == "Chèque Santé" || programName == "Cheque Santé" || programName == "Ch\u00e8que Sant\u00e9") {
      let activeOrInactivePolicies = [];
      var productId = "";
      var dateTo = !!edited && edited.dateTo != undefined ? edited.dateTo : "";
      var familyId = !!edited && edited.insuree != undefined ? edited.insuree.family.id : "";
      insureePolicies.forEach(function (policy) {
        if (policy.policy.effectiveDate <= edited.dateFrom && policy.policy.expiryDate >= edited.dateFrom) {
          if ((policy.policy.status == 2 || policy.policy.status == 8 || policy.policy.status == 4) && policy.policy.policyNumber != null) {
            activeOrInactivePolicies.push(policy)
          }
        }
      })
      var length = activeOrInactivePolicies.length
      if (length > 1) {
        chequeNumber = activeOrInactivePolicies[length - 1].policy.policyNumber
        productId = activeOrInactivePolicies[length - 1].policy.product.id;
      } else if (activeOrInactivePolicies.length == 1) {
        chequeNumber = activeOrInactivePolicies[0].policy.policyNumber;
        productId = activeOrInactivePolicies[0].policy.product.id;
      } else {
        chequeNumber = ""
      }
      if (chequeNumber != undefined) {
        prefix = chequeNumber;
        code = chequeNumber + suffix
      }
      edited[`prefix`] = chequeNumber
      if(dateTo != "" && familyId != "" && productId != ""){
        this.props.fetchPregnancyAge(dateTo, familyId, productId);
      }
    } else {
      var programCode = edited.program ? edited.program.code.substring(0, 3) : "";
      var dateTo = edited.dateTo ? edited.dateTo.substring(0, 4) : "";
      var codeFosa = edited.healthFacility ? edited.healthFacility.code : "";
      var csuNumber = `${codeFosa}.${dateTo}.${programCode}.`;
      if (csuNumber != undefined) {
        prefix = csuNumber;
        code = csuNumber + suffix
      }
      edited[`prefix`] = csuNumber
    }
    this.setState(
      {
        claimCodeError: this.state.claimCodeError,
        claimCode: code,
        claimSuffix: suffix,
        claimPrefix: prefix,
        policyNumber: chequeNumber
      },
      (e) => this.props.validateClaimCode(code),
    );
  }

  shouldValidate = (inputValue) => {
    if (shouldAutoGenerateClaimCode(this.props.modulesManager, this.props.edited)) return false;

    const { savedClaimCode } = this.props;
    const shouldValidate = inputValue !== savedClaimCode;
    return shouldValidate;
  };


  debounceUpdateCode = _debounce(
    this.validateClaimCode,
    this.props.modulesManager.getConf("fe-claim", "debounceTime", 800),
  );

  componentWillUnmount = () => {
    this.props?.clearClaim();
  };

  computePriceAdjusted() {
    const calculateTotal = (items) => {
      return items.reduce((total, currentItem) => {
        if (currentItem.status === CLAIM_DETAIL_REJECTED_STATUS) return 0;
        const price =
          parseFloat(currentItem.priceAdjusted) ||
          parseFloat(currentItem.priceApproved) ||
          parseFloat(currentItem.priceAsked) ||
          0;
        const priceTimesQty = price * (
          parseInt(currentItem?.qtyAdjusted) ||
          parseInt(currentItem?.qtyDisplayed) ||
          parseInt(currentItem?.qtyApproved) ||
          parseInt(currentItem?.qtyProvided) ||
          0
        );
        return total + priceTimesQty;
      }, 0);
    };

    const totalServices = this.props.edited?.services ? calculateTotal(this.props.edited.services) : 0;
    const totalItems = this.props.edited?.items ? calculateTotal(this.props.edited.items) : 0;

    return totalServices + totalItems;
  }

  render() {
    const {
      intl,
      classes,
      edited,
      reset,
      readOnly = false,
      forReview,
      forFeedback,
      forAudit,
      isCodeValid,
      isCodeValidating,
      codeValidationError,
      userHealthFacilityFullPath,
      restore,
      isRestored,
      isDuplicate,
      resetServicesItems,
      pregnancyAge,
      mission_status,
    } = this.props;
    const { policyNumber, claimSuffix, claimCode, claimPrefix, claimCodeError } = this.state;
    if (!edited) return null;
    let totalClaimed = 0;
    let totalApproved = 0;
    let totalAudited = 0;
    let tdr;
    if (edited.items) {
      totalClaimed += edited.items.reduce((sum, r) => sum + claimedAmount(r), 0);
      totalApproved += edited.items.reduce((sum, r) => sum + approvedAmount(r), 0);
      totalAudited += edited.items.reduce((sum, r) => sum + auditedAmount(r), 0);
    }
    if (edited.services) {
      totalClaimed += edited.services.reduce((sum, r) => sum + claimedAmount(r), 0);
      totalApproved += edited.services.reduce((sum, r) => sum + approvedAmount(r), 0);
      totalAudited += edited.services.reduce((sum, r) => sum + auditedAmount(r), 0);
    }
    edited.claimed = _.round(totalClaimed, 2);
    edited.approved = _.round(totalApproved, 2);
    edited.amountAudited = _.round(totalAudited, 2);

    let ro = readOnly || !!forReview || !!forFeedback || !!forAudit;
    let roAudit = !!edited.audited || mission_status === CLAIM_MISSION_STATUS_CLOSED;

    var chequeNumber = policyNumber;
    const autoGenerateClaimCode = shouldAutoGenerateClaimCode(this.props.modulesManager, edited);
    var prefix = !!claimPrefix ? claimPrefix : "";
    var suffix = !!claimSuffix ? claimSuffix : "";
    var CLAIMPROGRAM = !!edited && edited.program != undefined ? edited.program?.nameProgram : "";

    if (CLAIMPROGRAM == "Chèque Santé" || CLAIMPROGRAM == "Cheque Santé" || CLAIMPROGRAM == "Ch\u00e8que Sant\u00e9") {
      let insureePolicies = edited?.insuree?.insureePolicies?.edges.map((edge) => edge.node) ?? [];
      let activeOrInactivePolicies = [];
      insureePolicies.forEach(function (policy) {
        if (policy.policy.effectiveDate <= edited.dateFrom && policy.policy.expiryDate >= edited.dateFrom) {
          if ((policy.policy.status == 2 || policy.policy.status == 8 || policy.policy.status == 4) && policy.policy.policyNumber != null) {
            activeOrInactivePolicies.push(policy)
          }
        }
      })
      var length = activeOrInactivePolicies.length
      if (length > 1) {
        chequeNumber = activeOrInactivePolicies[length - 1].policy.policyNumber
      } else if (length == 1) {
        chequeNumber = activeOrInactivePolicies[0].policy.policyNumber;
      } else {
        chequeNumber = ""
      }

      prefix = chequeNumber;
      if (edited.code && chequeNumber != undefined && chequeNumber != "") {
        suffix = !!claimCode ? claimCode.replace(prefix, '') : edited.code.replace(prefix, '');
      }
    } else {
      var programCode = !!edited && edited.program != undefined ? edited.program?.code || "" : "";
      var dateTo = !!edited && edited.dateTo != undefined ? edited.dateTo.substring(0, 4) : "";
      var codeFosa = !!edited && edited.healthFacility != undefined ? edited.healthFacility?.code : "";
      prefix = autoGenerateClaimCode
        ? `${codeFosa}.${programCode}.`
        : `${codeFosa}.${dateTo}.${programCode.substring(0, 3)}.`;
      if (edited.code && prefix != undefined && prefix != "") {
        suffix = edited.code.replace(prefix, '');
      }
    }
    if (edited.tdr === true) {
      tdr = "T";
    } else if (edited.tdr === false) {
      tdr = "F";
    }

    const showAuditExplanationField =
      (edited.status === STATUS_VALUATED && edited.auditStatus === AUDIT_STATUS_REJECTED) ||
      (edited.status === STATUS_REJECTED && edited.auditStatus === AUDIT_STATUS_ADOPTED);

    return (
      <Grid container>
        <ControlledField
          module="claim"
          id="Claim.healthFacility"
          field={
            <Grid item xs={3} className={classes.item}>
              <PublishedComponent
                pubRef="location.HealthFacilityPicker"
                value={edited.healthFacility}
                reset={reset}
                readOnly={true}
                required={true}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.insuree"
          field={
            <Grid item xs={3} className={classes.item}>
              <PublishedComponent
                pubRef={this.insureePicker}
                value={edited.insuree}
                reset={reset || isDuplicate}
                onChange={(v, s) => this.updateAttribute("insuree", v)}
                readOnly={ro || isRestored}
                required={true}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.visitDateFrom"
          field={
            <Grid item xs={2} className={classes.item}>
              <PublishedComponent
                pubRef="core.DatePicker"
                value={edited.dateFrom}
                module="claim"
                label="visitDateFrom"
                reset={reset}
                onChange={(d) => {
                  this.updateAttribute("dateFrom", d);
                  if (!edited.uuid) {
                    this.debounceUpdateCode(suffix)
                  }
                }}
                readOnly={ro}
                required={true}
                maxDate={edited.dateTo < edited.dateClaimed ? edited.dateTo : edited.dateClaimed}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.visitDateTo"
          field={
            <Grid item xs={2} className={classes.item}>
              <PublishedComponent
                pubRef="core.DatePicker"
                value={edited.dateTo}
                module="claim"
                label="visitDateTo"
                reset={reset}
                onChange={(d) => {
                  this.onChangeValue("dateTo", d);
                  if (!edited.uuid) {
                    this.debounceUpdateCode(suffix)
                  }
                }}
                readOnly={ro}
                required={true}
                minDate={edited.dateFrom}
                maxDate={edited.dateClaimed}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.claimedDate"
          field={
            <Grid item xs={2} className={classes.item}>
              <PublishedComponent
                pubRef="core.DatePicker"
                value={edited.dateClaimed ?? new Date()}
                module="claim"
                label="claimedDate"
                reset={reset}
                onChange={(d) => this.updateAttribute("dateClaimed", d)}
                readOnly={true}
                required={true}
                minDate={!!edited.dateTo ? edited.dateTo : edited.dateFrom}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.program"
          field={
            <Grid item xs={4} className={classes.item}>
              <PublishedComponent
                pubRef="claim.ClaimProgramPicker"
                name="program"
                hfId={edited?.healthFacility ? decodeId(edited.healthFacility.id) : 0}
                insureeId={edited?.insuree ? decodeId(edited.insuree.id) : 0}
                visitDateFrom={edited?.dateFrom ? edited.dateFrom : ""}
                label={formatMessage(intl, "claim", "programPicker.label")}
                value={edited.program}
                reset={reset}
                readOnly={!!edited && edited[`uuid`] ? true : ro}
                onChange={(v) => {
                  this.debounceUpdateCode("");
                  this.onChangeValue("program", v);
                  resetServicesItems();
                }}
                required={true}
              />
            </Grid>
          }
        />
        {
          !!edited && edited.program?.code == "PAL" && (
            <ControlledField
              module="claim"
              id="Claim.testNumber"
              field={
                <Grid item xs={2} className={classes.item}>
                  <TextInput
                    module="claim"
                    label="Claim.testNumber"
                    name="testNumber"
                    value={edited.testNumber}
                    readOnly={!!edited && edited[`uuid`] ? true : ro}
                    reset={reset}
                    required
                    onChange={(v) => this.updateAttribute("testNumber", v)}
                  />
                </Grid>
              }
            />
          )
        }
        {
          !!edited && edited.program?.code == "PAL" && (
            <ControlledField
              module="claim"
              id="Claim.tdr"
              field={
                <Grid item xs={2} className={classes.item}>
                  <TdrNumberPicker
                    readOnly={!!edited && edited[`uuid`] ? true : ro}
                    value={tdr}
                    reset={reset}
                    required
                    onChange={(v) => this.updateAttribute("tdr", v)}
                  />
                </Grid>
              }
            />
          )
        }
        {chequeNumber != undefined && chequeNumber != null && (
          <>
            <ControlledField
              module="policy"
              id="Claim.policyPregnancyAge"
              field={
                <Grid item xs={2} className={classes.item}>
                  <TextInput
                    module="policy"
                    label="policy.PregnancyAge"
                    name="pregnancyAge"
                    value={!!edited && !!edited.pregnancyAge ? edited.pregnancyAge : pregnancyAge}
                    readOnly={true}
                    reset={reset}
                  />
                </Grid>
              }
            />
            <ControlledField
              module="policy"
              id="Claim.policyNumber"
              field={
                <Grid item xs={2} className={classes.item}>
                  <TextInput
                    module="policy"
                    label="policy.PolicyNumber"
                    name="policyNumber"
                    value={chequeNumber}
                    readOnly={true}
                    reset={reset}
                  />
                </Grid>
              }
            />
          </>
        )}
        {!!prefix && (<ControlledField
          module="claim"
          id="Claim.codechfId"
          field={
            <Grid item xs={2} className={classes.item}>
              <TextInput
                module="claim"
                label="codechfId"
                required
                value={prefix}
                readOnly="true"
              />
            </Grid>
          }
        />
        )}
        <ControlledField
          module="claim"
          id="Claim.code"
          field={
            <Grid item xs={2} className={classes.item}>
              <TextInput
                module="claim"
                label="code"
                required={!autoGenerateClaimCode}
                value={autoGenerateClaimCode ? "Auto" : !edited.uuid ? claimSuffix : suffix}
                error={autoGenerateClaimCode ? null : claimCodeError}
                reset={reset}
                onChange={autoGenerateClaimCode ? undefined : this.debounceUpdateCode}
                readOnly={autoGenerateClaimCode || (!!edited && edited[`uuid`] ? true : false)}
                inputProps={{
                  "maxLength": this.codeMaxLength,
                  onKeyDown: this.preventDoubleQuoteKeyDown,
                  onPaste: this.preventDoubleQuotePaste,
                }}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.referHealthFacility"
          field={
            <Grid item xs={3} className={classes.item}>
              <PublishedComponent
                pubRef="location.HealthFacilityReferPicker"
                label={formatMessage(intl, "claim", "ClaimMasterPanel.referHFLabel")}
                value={
                  (edited.visitType === this.claimTypeReferSymbol ? edited.referFrom : edited.referTo) ??
                  this.EMPTY_STRING
                }
                reset={reset}
                readOnly={ro}
                required={this.isReferHFMandatory && edited.visitType === this.claimTypeReferSymbol}
                filterOptions={(options) =>
                  options?.filter((option) => option.uuid !== userHealthFacilityFullPath?.uuid)
                }
                filterSelectedOptions={true}
                onChange={(d) => this.updateAttribute("referHF", d)}
              />
            </Grid>
          }
        />
        <ControlledField
          module="claim"
          id="Claim.careType"
          field={
            <Grid item xs={forFeedback || forReview ? 2 : 3} className={classes.item}>
              <PublishedComponent
                pubRef="claim.CareTypePicker"
                name="careType"
                withNull={false}
                value={edited.careType}
                reset={reset}
                onChange={(value) => this.updateAttribute("careType", value)}
                readOnly={ro}
                required={this.isCareTypeMandatory}
              />
            </Grid>
          }
        />
        {!!forFeedback && (
          <Fragment>
            <ControlledField
              module="claim"
              id="Claim.status"
              field={
                <Grid item xs={2} className={classes.item}>
                  <ClaimStatusPicker readOnly={true} value={edited.status} />
                </Grid>
              }
            />
            <ControlledField
              module="claim"
              id="Claim.feedbackStatus"
              field={
                <Grid item xs={2} className={classes.item}>
                  <FeedbackStatusPicker readOnly={true} value={edited.feedbackStatus} />
                </Grid>
              }
            />
            <ControlledField
              module="claim"
              id="Claim.reviewStatus"
              field={
                <Grid item xs={2} className={classes.item}>
                  <ReviewStatusPicker readOnly={true} value={edited.reviewStatus} />
                </Grid>
              }
            />
          </Fragment>
        )}
        {!forFeedback && (
          <ControlledField
            module="claim"
            id="Claim.claimed"
            field={
              <Grid item xs={forReview || edited.status >= 4 ? 1 : 2} className={classes.item}>
                <AmountInput value={edited.claimed} module="claim" label="claimed" readOnly={true} />
              </Grid>
            }
          />
        )}
        {(forReview || edited.status >= 4) && !forFeedback && (
          <Fragment>
            <ControlledField
              module="claim"
              id="Claim.approved"
              field={
                <Grid item xs={1} className={classes.item}>
                  <AmountInput value={edited.approved || null} module="claim" label="approved" readOnly={true} />
                </Grid>
              }
            />
            <ControlledField
              module="claim"
              id="Claim.valuated"
              field={
                <Grid item xs={1} className={classes.item}>
                  <AmountInput value={this.computePriceAdjusted()} module="claim" label="valuated" readOnly={true} />
                </Grid>
              }
            />
            {forAudit && (
              <ControlledField
                module="claim"
                id="Claim.audited"
                field={
                  <Grid item xs={1} className={classes.item}>
                    <AmountInput value={edited.amountAudited} module="claim" label="audited" readOnly={true} />
                  </Grid>
                }
              />
            )}
          </Fragment>
        )}
        {!this.hideSecDiagnos && !forFeedback && (
          <Fragment>
            {Array.from({ length: this.numberOfAdditionalDiagnosis }, (_, diagnosisIndex) => (
              <ControlledField
                module="claim"
                id={`Claim.secDiagnosis${diagnosisIndex + 1}`}
                field={
                  <Grid item xs={3} className={classes.item}>
                    <PublishedComponent
                      pubRef="medical.DiagnosisPicker"
                      name={`secDiagnosis${diagnosisIndex + 1}`}
                      label={formatMessage(intl, "claim", `secDiagnosis${diagnosisIndex + 1}`)}
                      value={edited[`icd${diagnosisIndex + 1}`]}
                      reset={reset}
                      onChange={(value) => this.updateAttribute(`icd${diagnosisIndex + 1}`, value)}
                      readOnly={ro}
                    />
                  </Grid>
                }
              />
            ))}
          </Fragment>
        )}
        <ControlledField
          module="claim"
          id="Claim.visitType"
          field={
            <Grid item xs={forFeedback || forReview ? 2 : 3} className={classes.item}>
              <PublishedComponent
                pubRef="medical.VisitTypePicker"
                name="visitType"
                withNull={false}
                value={edited.visitType}
                reset={reset}
                onChange={(v, s) => this.updateAttribute("visitType", v)}
                readOnly={ro}
                required={true}
              />
            </Grid>
          }
        />
        {!forFeedback && (
          <ControlledField
            module="claim"
            id="Claim.mainDiagnosis"
            field={
              <Grid item xs={3} className={classes.item}>
                <PublishedComponent
                  pubRef="medical.DiagnosisPicker"
                  name="mainDiagnosis"
                  label={formatMessage(intl, "claim", "mainDiagnosis")}
                  value={edited.icd}
                  reset={reset}
                  onChange={(v, s) => this.updateAttribute("icd", v)}
                  readOnly={ro}
                  required
                />
              </Grid>
            }
          />
        )}
        <ControlledField
          module="claim"
          id="Claim.admin"
          field={
            <Grid item xs={4} className={classes.item}>
              <ClaimAdminPicker
                value={edited.admin}
                onChange={(v, s) => this.updateAttribute("admin", v)}
                readOnly
                required
              />
            </Grid>
          }
        />
        {!forFeedback && (
          <Fragment>
            <ControlledField
              module="claim"
              id="Claim.explanation"
              field={
                <Grid item xs={this.showAdjustmentAtEnter ? 4 : 8} className={classes.item}>
                  <TextInput
                    module="claim"
                    label="explanation"
                    value={edited.explanation}
                    reset={reset}
                    onChange={(v) => this.updateAttribute("explanation", v)}
                    readOnly={ro}
                    required={this.isExplanationMandatoryForIPD && edited.careType === IN_PATIENT_STRING ? true : false}
                  />
                </Grid>
              }
            />
            {(!!forReview || forAudit || this.showAdjustmentAtEnter || edited.status >= 4) && (
              <ControlledField
                module="claim"
                id="Claim.adjustment"
                field={
                  <Grid item xs={4} className={classes.item}>
                    <TextInput
                      module="claim"
                      label="adjustment"
                      value={edited.adjustment}
                      reset={reset}
                      onChange={(v) => this.updateAttribute("adjustment", v)}
                      readOnly={readOnly || edited.reviewStatus >= 8}
                    />
                  </Grid>
                }
              />
            )}
            {forAudit && (
              <Fragment>
                <ControlledField
                  module="claim"
                  id="Claim.auditStatus"
                  field={
                    <Grid item xs={3} className={classes.item}>
                      <PublishedComponent
                        pubRef="claim.AuditStatusPicker"
                        withLabel
                        label="auditStatus"
                        value={edited.auditStatus}
                        onChange={(v) => this.updateAttribute("auditStatus", v)}
                        readOnly={roAudit || !forAudit}
                        required={true}
                      />
                    </Grid>
                  }
                />
                <Fragment>
                {edited.auditStatus === AUDIT_STATUS_REJECTED && (
                  <ControlledField
                    module="claim"
                    id="Claim.rejectionMotive"
                    field={
                      <Grid item xs={4} className={classes.item}>
                        <SelectInput
                          module="claim"
                          label="auditRejectionMotif"
                          value={edited.rejectionMotive}
                          options={AUDIT_REJECTION_MOTIF.map((v) => ({
                            value: v,
                            label: formatMessage(intl, "claim", `auditRejectionMotif.${v}`),
                          }))}
                          onChange={(v) => this.updateAttribute("rejectionMotive", v)}
                          readOnly={roAudit || !forAudit}
                          required={true}
                        />
                      </Grid>
                    }
                  />
                )}
                {showAuditExplanationField && (
                  <ControlledField
                    module="claim"
                    id="Claim.auditExplanation"
                    field={
                      <Grid item xs={4} className={classes.item}>
                        <TextInput
                          module="claim"
                          label={formatMessage(intl, "claim", "explanation")}
                          value={edited.auditExplanation}
                          onChange={(v) => {
                            this.updateAttributes({
                              auditExplanation: v,
                            });
                          }}
                          readOnly={roAudit || !forAudit}
                          required={true}
                        />
                      </Grid>
                    }
                  />
                )}
                </Fragment>
              </Fragment>
            )}
          </Fragment>
        )}
        <Contributions
          claim={edited}
          readOnly={ro}
          insuree={edited.insuree}
          dateTo={edited.dateTo}
          dateFrom={edited.dateFrom}
          updateAttribute={this.updateAttribute}
          updateAttributes={this.updateAttributes}
          updateExts={this.updateExts}
          updateExt={this.updateExt}
          restore={restore}
          isRestored={isRestored}
          contributionKey={CLAIM_MASTER_PANEL_CONTRIBUTION_KEY}
        />
        {forAudit && (
          <Fragment>
            <ControlledField
              module="claim"
              id="Claim.auditStatus"
              field={
                <Grid item xs={2} className={classes.item}>
                  <PublishedComponent
                    pubRef="claim.AuditStatusPicker"
                    withLabel
                    label="auditStatus"
                    value={edited.auditStatus}
                    onChange={(v) => this.updateAttribute("auditStatus", v)}
                    readOnly={roAudit || !forAudit}
                    required={true}
                    claimStatus={edited.status}
                  />
                </Grid>
              }
            />
            <Fragment>
            {edited.auditStatus === AUDIT_STATUS_REJECTED && (
              <ControlledField
                module="claim"
                id="Claim.rejectionMotive"
                field={
                  <Grid item xs={4} className={classes.item}>
                    <SelectInput
                      module="claim"
                      label="auditRejectionMotif"
                      value={edited.rejectionMotive}
                      options={AUDIT_REJECTION_MOTIF.map((v) => ({
                        value: v,
                        label: formatMessage(intl, "claim", `auditRejectionMotif.${v}`),
                      }))}
                      onChange={(v) => this.updateAttribute("rejectionMotive", v)}
                      readOnly={roAudit || !forAudit}
                      required={true}
                    />
                  </Grid>
                }
              />
            )}
            {showAuditExplanationField && (
              <ControlledField
                module="claim"
                id="Claim.auditExplanation"
                field={
                  <Grid item xs={4} className={classes.item}>
                    <TextInput
                      module="claim"
                      label={formatMessage(intl, "claim", "explanation")}
                      value={edited.auditExplanation}
                      onChange={(v) => {
                        this.updateAttributes({
                          auditExplanation: v,
                        });
                      }}
                      readOnly={roAudit || !forAudit}
                      required={true}
                    />
                  </Grid>
                }
              />
            )}
            </Fragment>
          </Fragment>
        )}
      </Grid>
    );
  }
}

const mapStateToProps = (state) => ({
  userHealthFacilityFullPath: !!state.loc ? state.loc.userHealthFacilityFullPath : null,
  savedClaimCode: state.claim.claim?.code,
  isCodeValid: state.claim.validationFields?.claimCode?.isValid,
  isCodeValidating: state.claim.validationFields?.claimCode?.isValidating,
  codeValidationError: state.claim.validationFields?.claimCode?.validationError,
  pregnancyAge: state.claim.pregnancyAge,
  fetchedPregnancyAge: state.claim.fetchedPregnancyAge,
});

const mapDispatchToProps = (dispatch) => {
  return bindActionCreators(
    {
      claimHealthFacilitySet,
      clearClaim,
      validateClaimCode,
      fetchPregnancyAge,
    },
    dispatch,
  );
};

export default withModulesManager(
  injectIntl(connect(mapStateToProps, mapDispatchToProps)(withTheme(withStyles(styles)(ClaimMasterPanel)))),
);
