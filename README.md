# Republic of Avena: Leave Lottery Administration Portal

## Before anything official
1. Your policy is in `public/data/public/policy.md`, word for word. The President must still *adopt* it from Administration.
2. The Importance Index points are a **draft** until your government approves them.
3. Make any software changes **before** registration closes (Section 10).

## How the policy is applied
- Registration closes six calendar months before the drawing date. A later cycle opens automatically when a renunciation is recorded.
- The drawing date is final once set, except after a Section 9 emergency in which it fell due.
- A later cycle's drawing cannot be within five years of the previous one (our reading of "once every five years").
- Removals are limited to the four Section 3 grounds.
- Weights never change after closing (Sections 4 and 10), even if a weighting appeal is upheld. Names and ID codes can be corrected.
- Publishing the list after the 30 days of Section 5 is a breach; the engine allows it with a logged reason so the cycle is not stuck.

## Questions your Government should settle (amendment needs an Act, Section 14)
1. **Wrong weights found after closing.** Sections 5 and 11 expect correction; Sections 4 and 10 forbid changing weights.
2. **Software malfunction.** Section 8 orders a redraw; Section 10 forbids changing the software. The engine lets a repaired version be used only when a redraw is ordered for malfunction. The policy does not expressly say this is allowed.
3. **Honest identity error.** Section 7 allows denial for it, but Section 8 only redraws for identity *fraud*.
4. **"Weight".** Section 13 calls it a percentage. Section 3 removals change percentages, so the engine freezes each person's underlying weight instead.

## Architecture
| Part | Where | Contains |
|---|---|---|
| Website | public repo, GitHub Pages | pages, published data, sealed submissions as issues |
| Records | private repo | citizen data, audit chain, engine, workflows |

Government employees register citizens in the **Government Office** page, using their own token. The workflow checks their GitHub login and role, calculates the weights and publishes a safe summary. Citizens only view.

The official wheel is in the Government Office. The engine picks and records the winner first; the wheel then lands on that result.

## National Importance Index (ANII)
A citizen's positions give a score from 0 to 100. Higher score, smaller chance: `W = 1/(1+I/25)²`, share = W ÷ total W.
Each of the seven factors takes the highest position only; each extra body served adds 2 (maximum 5). Edit points under Government Office > Importance Index.

**Citizen system:** there is no live connection to your other app. Export citizens from it as CSV (`id,name,positions`) and import under *Citizen records*; re-import to synchronise. Only those rows change. Positions are written `Body|Title`, for example `ASA|Head of ASA;Military rank|Soldier`. A row whose positions cell is empty clears that citizen's positions; leave out the whole column to keep them. National IDs are stored only in the private repository. A very large import may exceed GitHub's input limit, so import in batches of about 300.

## Limits of GitHub-only (read these)
- **Anyone with write access to the records repo can read all private data and can push around the engine.** Every official who acts from the console needs write access. Appoint only trusted people.
- Tampering is *detectable*, not impossible. The engine chains audit hashes and checks the last published one. Someone controlling both repos can rewrite both, so witnesses should save the list fingerprint and audit head before each drawing.
- Randomness is Node's `crypto.randomBytes` on a GitHub runner. It is cryptographically secure but not independently provable: you trust GitHub and the people controlling the repo. A repo controller could delete a drawing and draw again; the saved public history and witnesses are your check.
- Witness confirmation proves three accounts clicked, not that three people were in the room. The recording covers that.
- The engine cannot verify citizenship, identity, deaths, fraud or whether an emergency is real. Officials decide; it records.
- Submit one official action at a time and wait. GitHub drops older queued runs.
- Free private repos include limited Actions minutes (check your plan). The hourly refresh uses roughly 750 a month.
- Free private repos may not offer branch protection.

## Setup
1. Create a free **GitHub organisation** (fine-grained tokens work properly for multiple officials there).
2. Create `avena-leave-lottery` (**public**) and `avena-records` (**private**), each with a `main` branch.
3. Upload the *contents* of `public/` to the public repo and of `records/` to the private repo. Include hidden items (`.github`, `.nojekyll`). Uploading with GitHub Desktop or `git push` is easiest.
4. Edit `data/public/config.json` in the public repo with your real `owner/repo` names.
5. Public repo > Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
6. Create the **publishing token**: Settings (your account) > Developer settings > Fine-grained tokens. Resource owner: the organisation. Repository: only `avena-leave-lottery`. Permissions: Contents read/write. Set an expiry.
7. In `avena-records` > Settings > Secrets and variables > Actions:
   - Secret `PUBLIC_REPO_TOKEN`: the token above
   - Variable `PUBLIC_REPO`: `org/avena-leave-lottery`
   - Variable `PRESIDENT_LOGIN`: the President's exact GitHub username (used only at first initialisation)
8. In `avena-records` > Actions, enable workflows, then run **Official records** with action `refresh`. This creates the records.
9. **Officials' tokens**: each official creates their own fine-grained token for only `avena-records` with Actions read/write and Contents read. Short expiry. Never share or commit one. To rotate, make a new one; no code changes.
10. Give each official write access to `avena-records`. The President then uses *Set officials and roles*, e.g. `{"pres-login":"president","a":"registrar","b":"appeals","c":"drawing","d":"witness"}`.
11. Import citizens and check their appointments, set the drawing date (and, for the first cycle, the opening date), adopt the policy and approve the weighting.

## Running a drawing
Close registration (after the deadline) > publish list > settle appeals > declare verification complete > on or after the drawing time, start recording > open session > three officials each confirm as witness with their own token > **spin the official wheel**. The result publishes at once. Afterwards upload the video to a Release in `avena-records` (under 2 GB per file), then *Verify an uploaded recording*. The public site shows its fingerprint; the video stays private unless you publish it.

## Backups and retention
A weekly workflow saves records as a private Release. It does **not** include recordings or survive deletion of the repository or organisation. After every drawing and every quarter, download the backup, recordings, and both repos (`git clone --mirror`) to two offline places. Records in Git stay until the repo is deleted; workflow logs expire.

## Testing checklist
Run `node --test scripts/test.mjs` in the records folder. Then, in a **throwaway pair of repos**:
- [ ] A registered citizen appears on the wheel; duplicate and late ones are refused
- [ ] Importance Index: the breakdown adds up to the score, and a higher score gives a smaller share
- [ ] Test wheel spins without changing any record
- [ ] A non-official and a wrong role are refused (red run)
- [ ] Frozen weights do not change after the deadline
- [ ] Drawing is refused without approval, policy, or three witnesses
- [ ] A second drawing is refused without a redraw order
- [ ] Editing `records/db.json` by hand makes the next run fail
- [ ] Phone layout, dark mode, printing the policy

Never enter the fictional demo citizens into the real records repo.
