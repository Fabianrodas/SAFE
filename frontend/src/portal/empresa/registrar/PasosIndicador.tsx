import { STEPS, type WizardStep } from './wizard'

export function PasosIndicador({ step }: { step: WizardStep }) {
  return (
    <ol className="flex flex-wrap gap-2.5 sm:gap-4.5">
      {STEPS.map((s) => (
        <li key={s.n} className="flex items-center gap-2">
          <span
            className={`grid h-7.5 w-7.5 place-items-center rounded-full border text-[13px] font-bold ${
              s.n === step
                ? 'border-navy-600 bg-navy-600 text-white'
                : s.n < step
                  ? 'border-emerald-brand bg-emerald-soft text-emerald-deep'
                  : 'border-line bg-card text-ink-500'
            }`}
          >
            {s.n}
          </span>
          <span className={`text-[13px] ${s.n === step ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  )
}
