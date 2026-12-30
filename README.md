# ESG_ClaimCheckerUI

Web app for the ESG Claim Checker, in the light design: dark sidebar, white working area. The API and engine live in [ESG_ClaimChecker](https://github.com/DhananjayaSenadheera/ESG_ClaimChecker).

The UI never talks to Claude or the database, and holds no scoring logic. It only calls the API.

## Run it locally

Needs Node 22 or later. Start the API first (see the API repo's README). It listens on `http://localhost:5276`, and the dev server forwards `/api` and `/health` to it.

```bash
npm install
npm run dev
```

The top bar shows whether the API is reachable.

## Label check

`/label-check` checks the green claims on a clothing label: pasted words, a product page link or a picture. A picture can be chosen with the button or dropped anywhere on the form; a file dropped beside the form does nothing. A picture is drawn again in the browser before it is sent (upright, smaller, without the place and camera data in the file). The server keeps no picture, so after a reload the page shows the words that were read. The lines between the label and the answers flow from the claim to its answer and can be stopped. They are decoration: without them, on small screens for example, the numbers join the two.

## Suppliers

`/suppliers` lists the companies the customer buys from, apart from their own companies. When an analyst or admin opens one that is not confirmed yet, the app looks its name up in Companies House and suggests companies. Nothing counts as confirmed until they pick one. After that the page shows its legal name, number and status from Companies House and its parent from GLEIF, each with the date it was checked. When a register gives no answer, or no key is set up, the page says "Not checked" with the reason, never that nothing was found. A wrong choice can be taken back after one question, and both registers can be asked again. When someone else changed the supplier meanwhile, the page says so and shows what is there now. Suppliers do not get a score.

Under "Public records" the supplier page shows what SBTi, the EU and UK emissions registries, the offset registries, the ASA's rulings and the CMA's consumer cases have about a confirmed company. Each says "Record found", "No record found" or "Not checked", with its reasons, date and the names searched, and all three look alike: a record is not good or bad news. A person starts the search, can change the names (up to 6) and says for each possible record whether it is about the company, its parent or neither. Answers that are not saved give way when someone else answered first. "Your rules" on `/suppliers` holds the customer's own rules in their words. "Your decision" records go ahead, look closer or do not use, with a note. The app never suggests or preselects one, never says whether a rule applies, and the list of suppliers does not show decisions. "Check the seal" works an earlier decision out again and says whether it is still the same.

## Docker

`Dockerfile` builds the app and serves it with nginx (non-root, port 8080). nginx forwards `/api` and `/health` to the `api` container and allows 50 MB uploads. The stack that runs it lives in the API repo: `deploy/local/docker-compose.yml`, at http://localhost:8088.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run size # after a build
```

## Stack

Vite, React, TypeScript, React Router, Geist fonts (bundled, no CDN), Vitest and Testing Library.

## Secret scanning

gitleaks runs before every commit (`sh scripts/install-hooks.sh`, needs `brew install gitleaks`) and on every push and pull request.
