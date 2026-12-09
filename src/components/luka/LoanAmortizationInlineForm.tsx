// ─── Loan Amortization: inline prod form (Dec 1 review with Atin) ─────────────
// Prod layout: "Upload Loan Agreement to Auto-Fill" → OR → "Provide Inputs" → Clear All / Submit.
// Changes agreed with Atin:
//   • After Submit the form is locked (no direct edits). Changes go through Rerun, which opens a
//     new form pre-filled with the previous values.
//   • If the document has more than one loan, Luka stops and asks which loan to use instead of
//     auto-selecting one.
import { useRef, useState } from "react";
import { UploadCloud, Eye, FileText, Loader2, Sparkles, Trash2, AlertCircle, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { LoanAmortizationPrompt, type LoanAmortData, type LoanAmortFormHandle, type TBOption } from "./LoanAmortizationPrompt";
import { EMPTY_LOAN, mockExtract, type ExtractedLoan, type FieldMetaMap } from "./loanAmortExtraction";

export interface AmortFile { name: string; url: string; mime: string }
export interface AmortSample { name: string; hint: string; url: string; mime: string }

interface Props {
  initial: LoanAmortData;
  initialFile: AmortFile | null;
  locked: boolean;
  tbAccounts?: TBOption[];
  samples?: AmortSample[];
  previewUrl?: string | null;
  onPreview: (file: AmortFile) => void;
  onSubmit: (data: LoanAmortData, file: AmortFile | null) => void;
}

const MAX_BYTES = 2 * 1024 * 1024;
const hasInput = (f: LoanAmortData) =>
  [f.loanTenure, f.principalAmount, f.annualInterestRate, f.loanStartDate, f.paymentFrequency, f.firstPaymentDate,
   f.compoundingFrequency, f.interestOnlyPeriod, f.fixedPaymentAmount, f.balloonAmount].some(v => String(v ?? "").trim());

export function LoanAmortizationInlineForm({ initial, initialFile, locked, tbAccounts, samples, previewUrl, onPreview, onSubmit }: Props) {
  const formRef = useRef<LoanAmortFormHandle>(null);
  const [file, setFile] = useState<AmortFile | null>(initialFile);
  const [extracting, setExtracting] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [loans, setLoans] = useState<ExtractedLoan[]>([]);            // loans found in the document
  const [picked, setPicked] = useState<string | null>(null);           // loan chosen for this schedule
  const [pendingPick, setPendingPick] = useState<string | null>(null); // radio selection before confirming
  const [formInit, setFormInit] = useState<LoanAmortData>(initial);
  const [formMeta, setFormMeta] = useState<FieldMetaMap | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const [current, setCurrent] = useState<LoanAmortData>(initial);

  const needsPick = loans.length > 1 && !picked;
  const pickedLoan = loans.find(l => l.id === picked);
  const canSubmit = !locked && !extracting && !needsPick && (!!file || hasInput(current));

  const loadForm = (data: LoanAmortData, meta?: FieldMetaMap) => {
    setFormInit(data); setFormMeta(meta); setCurrent(data); setFormKey(k => k + 1);
  };

  const extract = (f: AmortFile) => {
    setFile(f); setUploadErr(null); setExtracting(true); setLoans([]); setPicked(null); setPendingPick(null);
    setTimeout(() => {
      const res = mockExtract(f.name);
      setExtracting(false);
      if (res.kind === "wrong-type") {
        setFile(null);
        setUploadErr(`This looks like ${res.detectedAs}, not a loan agreement. Upload a loan agreement or enter the details below.`);
        return;
      }
      setLoans(res.loans);
      if (res.loans.length === 1) { setPicked(res.loans[0].id); loadForm(res.loans[0].data, res.loans[0].meta); }
      // 2+ loans: stop and ask (handled by the picker below)
    }, 1500);
  };

  const pickFile = (raw: File | null) => {
    if (!raw) return;
    if (raw.type !== "application/pdf") { setUploadErr("Only PDF files are supported."); return; }
    if (raw.size > MAX_BYTES) { setUploadErr("This file is over 2 MB. Please upload a smaller PDF."); return; }
    extract({ name: raw.name, url: URL.createObjectURL(raw), mime: raw.type });
  };
  const browse = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".pdf,application/pdf";
    inp.onchange = e => pickFile((e.target as HTMLInputElement).files?.[0] ?? null);
    inp.click();
  };
  const removeFile = () => {
    setFile(null); setLoans([]); setPicked(null); setPendingPick(null); setUploadErr(null);
    loadForm({ ...EMPTY_LOAN, tbLoanAccount: current.tbLoanAccount, tbInterestAccount: current.tbInterestAccount });
  };
  const confirmPick = () => {
    const l = loans.find(x => x.id === pendingPick);
    if (!l) return;
    setPicked(l.id); loadForm(l.data, l.meta);
  };
  const changeLoan = () => { setPendingPick(picked); setPicked(null); };

  const fileChip = file && (
    <div className="inline-flex items-center gap-2.5 h-[46px] pl-1.5 pr-2 rounded-[10px] border border-border bg-background max-w-[260px] shrink-0">
      <span className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
        {extracting ? <Loader2 className="h-4 w-4 text-primary animate-spin" /> : <FileText className="h-4 w-4 text-foreground" />}
      </span>
      <span className="text-sm text-foreground truncate" title={file.name}>{file.name}</span>
      {!locked && !extracting && (
        <button onClick={removeFile} aria-label="Remove document" title="Remove" className="p-1 rounded-[6px] text-red-500 hover:bg-red-50 shrink-0">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
      {!extracting && (
        <button onClick={() => onPreview(file)} aria-label="Preview document" title="Preview"
          className={cn("p-1 rounded-[6px] border shrink-0 transition-colors",
            previewUrl === file.url ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-foreground hover:bg-muted")}>
          <Eye className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  return (
    <div className={cn("rounded-[12px] border border-border bg-background p-5 space-y-4", locked && "bg-muted/[0.15]")}>
      {/* ── Upload ── */}
      <div>
        <p className="text-sm font-semibold text-foreground mb-2">Upload Loan Agreement to Auto-Fill <span className="text-red-500">*</span></p>
        <div className="flex items-center gap-3 flex-wrap">
          {!locked && (
            <div
              onClick={browse}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0] ?? null); }}
              className="flex-1 min-w-[320px] max-w-[560px] h-[46px] flex items-center justify-center gap-3 rounded-[10px] border border-border bg-background cursor-pointer hover:border-primary/50 hover:bg-primary/[0.02] transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-muted flex items-center justify-center"><UploadCloud className="h-4 w-4 text-foreground" /></span>
              <span className="text-sm text-foreground"><span className="font-medium">Click to upload</span> or drag and drop</span>
              <span className="text-sm text-muted-foreground">PDF (max. 1 file,max. 2MB)</span>
            </div>
          )}
          {fileChip}
        </div>
        {uploadErr && (
          <p className="mt-2 text-sm text-red-600 flex items-start gap-1.5"><AlertCircle className="h-4 w-4 mt-[1px] shrink-0" />{uploadErr}</p>
        )}
        {!locked && !file && samples && samples.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Prototype samples:{" "}
            {samples.map((s, i) => (
              <span key={s.name}>
                <button onClick={() => extract({ name: s.name, url: s.url, mime: s.mime })} className="text-primary hover:underline" title={s.hint}>{s.name}</button>
                {i < samples.length - 1 && " · "}
              </span>
            ))}
          </p>
        )}
      </div>

      {/* ── Multiple loans: Luka stops and asks ── */}
      {!locked && needsPick && (
        <div className="rounded-[10px] border border-primary/25 bg-primary/[0.04] p-4 space-y-3">
          <div className="flex items-start gap-2">
            <Sparkles className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-sm text-foreground">
              I found <span className="font-semibold">{loans.length} loans</span> in <span className="font-semibold">{file?.name}</span>. Which loan should I use for this amortization schedule?
            </p>
          </div>
          <div className="space-y-2" role="radiogroup" aria-label="Loans found in the document">
            {loans.map(l => {
              const sel = pendingPick === l.id;
              return (
                <button key={l.id} role="radio" aria-checked={sel} onClick={() => setPendingPick(l.id)}
                  className={cn("w-full flex items-start gap-3 text-left rounded-[8px] border px-3 py-2.5 bg-background transition-colors",
                    sel ? "border-primary ring-1 ring-primary/30" : "border-border hover:border-primary/40")}>
                  <span className={cn("mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0", sel ? "border-primary" : "border-muted-foreground/50")}>
                    {sel && <span className="w-2 h-2 rounded-full bg-primary" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{l.label}</span>
                    {l.sub && <span className="block text-xs text-muted-foreground mt-0.5">{l.sub}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button onClick={confirmPick} disabled={!pendingPick}
              className={cn("h-9 px-4 rounded-[8px] text-sm font-medium transition-colors",
                pendingPick ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground cursor-not-allowed")}>
              Use this loan
            </button>
          </div>
        </div>
      )}
      {/* Rerun with a document: keep showing which loan the values came from */}
      {loans.length === 0 && file && file.name === initialFile?.name && initial.loanName && (
        <p className="text-sm text-foreground flex items-center gap-1.5">
          <Check className="h-4 w-4 text-primary" />
          Using <span className="font-semibold">{initial.loanName}</span> from {file.name}
        </p>
      )}
      {pickedLoan && loans.length > 1 && (
        <p className="text-sm text-foreground flex items-center gap-1.5">
          <Check className="h-4 w-4 text-primary" />
          Using <span className="font-semibold">{pickedLoan.label}</span> from {file?.name}
          {!locked && <button onClick={changeLoan} className="ml-1 text-primary hover:underline">Change loan</button>}
        </p>
      )}

      {/* ── OR ── */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-border" />
        <span className="text-xs text-muted-foreground">OR</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      {/* ── Provide Inputs (locked after Submit; disabled while Luka waits for a loan choice) ── */}
      <fieldset disabled={locked || needsPick || extracting} className={cn("min-w-0", (locked || needsPick || extracting) && "opacity-60")}>
        <LoanAmortizationPrompt
          key={formKey}
          ref={formRef}
          initial={formInit}
          meta={formMeta}
          tbAccounts={tbAccounts}
          onChange={setCurrent}
          onSubmit={data => onSubmit({ ...data, uploadedFile: file?.name ?? null }, file)}
        />
      </fieldset>

      {!locked && (
        <div className="flex items-center gap-2 pt-1">
          <button onClick={() => formRef.current?.clear()} disabled={!canSubmit}
            className={cn("h-10 w-[180px] rounded-[8px] text-sm font-medium border transition-colors",
              canSubmit ? "border-border bg-muted/40 text-foreground hover:bg-muted" : "border-transparent bg-muted/30 text-muted-foreground cursor-not-allowed")}>
            Clear All
          </button>
          <button onClick={() => formRef.current?.submit()} disabled={!canSubmit}
            className={cn("h-10 w-[180px] rounded-[8px] text-sm font-semibold transition-colors",
              canSubmit ? "text-white bg-gradient-to-r from-[hsl(265_80%_55%)] to-[hsl(222_60%_25%)] hover:opacity-90" : "bg-muted/30 text-muted-foreground cursor-not-allowed")}>
            Submit
          </button>
        </div>
      )}
    </div>
  );
}
