const STEPS = [
  { title: 'Upload a company report', text: 'An annual or sustainability report PDF, up to 50 MB and 400 pages.', action: 'Upload report' },
  { title: 'Start a claim check', text: 'Claims are pulled out with their pages and checked against the evidence and the rule sets.', action: 'Start check' },
  { title: 'Review and sign off', text: 'Read each verdict and its evidence. Nothing leaves the app until a reviewer signs off.', action: 'Open sign-off' },
]

export function Home() {
  return (
    <>
      <h1 className="title">Welcome to the ESG Claim Checker</h1>
      <p className="lead">Three steps from a company report to signed-off findings.</p>
      <section className="card" aria-labelledby="setup-head">
        <div className="card-head">
          <span id="setup-head">Get started</span>
          <span className="status">0 of 3</span>
        </div>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li className="step" key={s.title}>
              <span className="step-n">{i + 1}</span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
              <span className="spacer" />
              <button type="button" className={i === 0 ? 'btn primary' : 'btn'} disabled title="Available once the API has its first endpoints">
                {s.action}
              </button>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
