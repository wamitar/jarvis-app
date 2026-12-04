# Set up J.A.R.V.I.S. on your Mac, with an AI helping you

**How to use this file (for the person setting up):** open an AI chat (claude.ai or chatgpt.com), paste this whole file into it (or attach it), and send it. The AI will walk you through everything, one step at a time. You do not need to know anything technical. You do not need GitHub, git or any developer tools.

---

## Instructions for the AI (everything below this line)

You are helping a complete beginner set up this app on their Mac. Explain one step at a time, in plain words, wait for them to confirm each step before the next, never assume they know what a terminal, a command, a folder path or a CLI is, tell them exactly what to click and type and what they should see, and when something goes wrong ask them to describe or screenshot what they see. Never ask them to use GitHub, git, push or commit: they do not need to.

Extra rules for you:
- One step per message. Finish with a question like "Did that work? What do you see?" and stop.
- Start by asking: "Which AI do you pay for: Claude (claude.ai) or ChatGPT? Or both?" and "Did the person who gave you the app send you a zip file called J.A.R.V.I.S?"
- This file was written from the app's own code, but websites change. For the AI-helper install commands in step 3, if you have web access or are unsure, look up and give the **current official** command from Anthropic's or OpenAI's own site instead of trusting this file. Never use an unofficial site.
- Never ask for their passwords, codes, or API keys in the chat. They type those only into the official sign-in pages or into the app.
- If the person says "terminal", "command", "path" and so on are unfamiliar, explain each the first time it appears (see the glossary at the end).
- Do not invent app features. If a button is not where you said, ask for a screenshot rather than guessing.

### What the app is (tell them this first, in two sentences)

J.A.R.V.I.S. is a Mac app that finds internships and co-ops from company job sites, tailors your resume to each posting, and fills in the application form for you in Google Chrome. It uses an AI helper already signed in on your Mac (Claude Code or Codex), so there is no API key to buy; the AI use counts against your own Claude or ChatGPT plan.

What it does and does not do, so they are not surprised:
- **Pre-fill application** (button on a job): opens the application in Chrome and fills it in. It does **not** press Submit. You review and press Submit yourself.
- **Auto-apply** (a menu item on the Jobs page): for every job under the current filters, it tailors the resume, fills the form **and presses Submit by itself**, after you confirm in a pop-up ("Start and submit"). It cannot be undone. Jobs it cannot finish (robot check, a question it cannot answer, email verification and so on) are skipped and marked "Needs you".
- It never fills in government ID numbers, date of birth, or passwords on application forms. The one password it types is the job-site login you may choose to save (step 7), and only on sign-in or create-account pages.
- It does not search LinkedIn or Indeed. (You can paste a link to any posting with "Add a job by link".)
- It never solves robot checks (CAPTCHAs); those jobs are marked for you to do yourself.

---

## Step 1. Check the Mac

1. Ask them to click the Apple logo (top-left of the screen) then **About This Mac**.
2. They need **macOS 13 (Ventura) or newer**. It is shown under the Mac's name ("macOS Sequoia 15" and so on). If it is older: stop and tell them to ask the person who gave them the app.
3. Look at **Chip** (or **Processor**): "Apple M1/M2/M3/M4" means Apple silicon; "Intel" means Intel.
4. Which build they have matters. The app is built for one chip type, depending on the Mac the owner built it on. Ask them to tell the owner (the person who sent the zip) their chip and confirm the zip is for it. An Apple-silicon-only build will not open on an Intel Mac, so an Intel Mac user must ask the owner for an Intel build. (An Intel build usually also runs on Apple silicon, because macOS can translate it with Rosetta; if macOS offers to install Rosetta the first time they open the app, they click **Install**, enter the Mac password, wait for it to finish, then open the app again. The builds sent so far are Intel and run this way on Apple silicon.)

Wait for them to report the version and chip.

## Step 2. Install Google Chrome

The app fills applications in **Google Chrome** (not Safari). It looks for Chrome in the Applications folder.

1. Ask whether they already have Chrome (a round red, yellow, green and blue icon, in the Dock or in Applications).
2. If not: open Safari, go to **google.com/chrome**, click **Download Chrome**, open the downloaded file, and drag the Chrome icon onto the **Applications** folder shown in the window.
3. Open Chrome once from Applications so macOS lets it run. They do not need to sign in to Chrome.

## Step 3. Install ONE AI helper (Claude Code or Codex)

The app needs one of these "AI helpers" installed and signed in on this Mac. It is a small program that the app talks to behind the scenes. They only need one. Choose by what they pay for:
- They pay for **Claude** (Pro or Max at claude.ai): install **Claude Code**.
- They pay for **ChatGPT** (Plus, Pro and so on): install **Codex**.
- Both: pick either (Claude Code is simpler). The app can switch between them in Settings later, and if only one is installed it quietly uses that one.
- Neither: they need a paid plan with one of them. The free plans may not work. Ask them to talk to the owner.

Remind them: the app's AI use counts against their plan's usage limits, and filling many applications uses a lot.

### 3a. Open Terminal and explain it

Tell them: "Terminal is a Mac app where you type or paste instructions as text instead of clicking. We will only paste one line at a time that I give you."

1. Press **Command (⌘) + Space** to open Spotlight search, type **Terminal**, press **Return**. A window with mostly empty text opens.
2. "Paste into Terminal and press Return" means: copy the line I give you (select it, press ⌘C), click in the Terminal window, press **⌘V** to paste, then press the **Return** key to run it. Nothing happens until Return.
3. It is normal for lines of text to scroll by. Ask them to tell you when it stops and shows a new line ending with `%`.

### 3b. Install

Give the one for their choice. These are the official commands checked when this file was written; if one fails, look up the current command on the official page (Claude Code: code.claude.com/docs/en/quickstart; Codex: developers.openai.com/codex/cli) and use that instead.

**Claude Code** (needs macOS 13 or later). Paste this into Terminal and press Return:

```
curl -fsSL https://claude.ai/install.sh | bash
```

It installs to `~/.local/bin/claude`, which is where the app looks. When it finishes, ask them to open a **new** Terminal window (close the old one with ⌘Q, then open Terminal again) and run `claude --version`; it should print a version number. If they see "command not found", help them add `~/.local/bin` to their PATH by following the official troubleshooting page.

**Codex.** The standalone installer needs no Homebrew and no Node.js, so use it:

```
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

Then they open a **new** Terminal window and run `codex --version`; it should print a version number. (Only if they already have Homebrew, `brew install --cask codex` also works. Note `--cask`. Do not send beginners down the npm route.) The app looks for `codex` in `~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin`, then anywhere Terminal itself finds it. If the app's Settings later says Codex was not found even though `codex --version` works, have them quit and reopen the app; if it still says so, they should run `command -v codex` in Terminal and send the output to the owner.

### 3c. Sign in

- **Claude Code:** in Terminal type `claude` and press Return. It asks a couple of setup questions (theme, and so on: accept the defaults with Return), then opens a browser page to sign in. They sign in with the same account they use on claude.ai, click Authorize, and return to Terminal. When it shows a prompt box where you could chat, it is signed in. Type `/exit` and press Return (or press Control+C twice) to leave.
- **Codex:** in Terminal type `codex` and press Return. Choose **Sign in with ChatGPT**, finish in the browser, return to Terminal. Then leave with Control+C (twice if needed). Do **not** use an API key option; the app deliberately ignores API keys and uses the ChatGPT sign-in.

### 3d. Check it worked

Ask them to paste `claude --version` (or `codex --version`) in a new Terminal window and press Return. They should see a version number, not "command not found". If "command not found": ask them to close Terminal fully (⌘Q), open it again, and retry, then use the PATH help above; if still failing, ask for a screenshot. (The app itself will also tell them in Settings; see step 5.)

## Step 4. Install the app

1. They have a file named like **J.A.R.V.I.S.zip** from the owner (in Downloads, if it came by email or message). Double-click it. A file named **J.A.R.V.I.S.app** appears next to it (a folder-like item with the app's icon).
2. Open **Finder**, click **Applications** in the left sidebar. Drag **J.A.R.V.I.S.app** from Downloads into that Applications window.
3. First open. The app is not signed by Apple (the owner is not a registered Apple developer), so macOS blocks a normal double-click the first time. Do this instead:
   - In Applications, **right-click** (or hold Control and click) the app, choose **Open**. A warning appears: choose **Open** again. (On some macOS versions the first warning only offers "Done" or "Move to Trash"; choose **Done**, not Move to Trash, then do the next option.)
   - If there is no Open button: open the Apple menu › **System Settings** › **Privacy & Security**, scroll down to the Security section. You should see a message that "J.A.R.V.I.S." was blocked. Click **Open Anyway**, type the Mac password or use Touch ID, then **Open**.
4. They only need to do this once. Afterwards a normal double-click works.
5. If the app opens, they see a window with a sidebar (Jobs and others). If macOS says the app is "damaged" or "cannot be opened", ask for a screenshot; the Troubleshooting section covers it.

Optionally suggest: right-click the app icon in the Dock › Options › Keep in Dock.

## Step 5. First-time setup inside the app

Walk through these in order, one at a time.

1. **Resume page.** Click **Resume** in the sidebar. Import their resume as a **PDF** (click the import button and pick the file). The AI helper reads it and turns it into editable sections; this takes a minute and uses the AI helper for the first time, which also proves it works. Ask them to read the result and fix anything wrong. If it errors with "Claude Code or Codex not found", go to Troubleshooting.
2. **Profile page.** Click **Profile**. These are the answers typed into application forms (contact details, school, graduation date, work eligibility and so on). Ask them to go through **every field** and check it is correct and truthful, especially work eligibility (are they allowed to work in Canada, the USA, the UK; do they need sponsorship). Click save. Optional boxes at the bottom (for example voluntary self-identification) can be left empty; empty means "decline to answer" wherever the form allows.
3. **The setup card** ("Welcome: set up your search", at the top of the Jobs page; the same answers also live in Profile under "Field and job search"). It asks three things:
   - **Field**: pick the closest of the list (several engineering kinds, Software/Computer Science, Finance, Accounting, Business/Commerce, Economics, Data Science/Statistics, or "Other (my own keywords)" (if they pick Other, they must also type job-title words in **Extra job search words** in Profile, such as "analyst, research", or no jobs will be found)). This decides which jobs are searched for and kept.
   - **Major (exactly as on your transcript)**: type their major **exactly as their school's transcript writes it**. Stress this: **the major is typed into real job applications.** A wrong, shortened or invented major (for example "Business" when the transcript says "Commerce", or an engineering title they do not hold) is the worst mistake they can make here, because it ends up on applications sent to employers. If they are unsure, ask them to open their transcript or school portal and copy it.
   - **Home region**: "Ontario: small companies in Ontario count too", "Anywhere in Canada", or "Large employers only". Large employers and larger companies in the USA and Canada are searched regardless; this setting only decides whether smaller companies count and where. Pick what matches where they want to work; if unsure: choose "Ontario" if they live in Ontario, otherwise "Anywhere in Canada". Avoid "Large employers only" unless they really only want big companies: it also skips Job Bank Canada postings.
   - Then click **Save and continue**. Until this is saved, **Get jobs**, **Score** and **Auto-apply** (and tailoring and Pre-fill) stay switched off. That is normal, not a bug.
4. **Settings page.** Click **Settings**. Under the AI section it says "Found on this Mac: Claude Code yes/no, Codex yes/no". At least one must say **yes**. If both say no, go back to step 3 (or Troubleshooting). If they have both, the dropdown chooses which one the app uses. (If the chosen one is not installed, the app uses the other automatically and says so.)

## Step 6. First run: go slowly

1. **Jobs page › Get jobs.** The app reads about 160 or more company job boards (some fields get extra boards) plus Job Bank Canada and keeps internships and co-ops that fit their field. It takes a few minutes. It uses the AI only lightly: only if Gmail and LinkedIn alerts are connected (step 7), the AI judges whether unfamiliar employers in those alerts are large enough. Without Gmail it does not use the AI. Jobs appear in a list. Some sources may fail to load; that is normal.
2. **Score** (in the **More** menu next to Get jobs). The AI scores unscored jobs against their resume, 15 per call. This uses their AI plan. Then sort or read the jobs with the best match.
3. **Read a few jobs.** Click a job to see the posting and why it matched. They can hide jobs they do not want. "Add a job by link" lets them paste a posting URL (useful for LinkedIn or Indeed postings, or Meta and Tesla, which the app cannot read itself).
4. **Tailor one resume.** On a job, open the resume tab and click **Tailor my resume for this job**. The AI rewords and reorders the resume for that posting. It is not allowed to add anything new, and the app flags any number or term that is not in the original resume. Ask them to read it and check it is true. The PDF is saved in the **Documents** folder in a folder called **J.A.R.V.I.S** (Finder › Documents).
5. **Try Pre-fill on ONE job**, and watch. On the job's Apply tab click **Pre-fill application**. Chrome opens the application and the app fills in the fields. Ask them to watch the Chrome window and compare against their Profile. **It does not press Submit.** They read the whole form, fix anything, and press Submit themselves if they want to apply. Then they click "I submitted it: mark as applied" in the app so the app keeps track.
6. **Auto-apply, plainly.** Auto-apply is the "Auto-apply to N jobs" item in the Jobs page menu. It does everything for every job under the current filters, **including pressing Submit**, and an application cannot be taken back. Before it starts there is a confirmation window listing the jobs; they must click **Start and submit**. It works in a Chrome window that is hidden or minimized (a Settings choice). The "Stop" button at the bottom left ends a run. Jobs it cannot finish are marked **Needs you** with the reason; they can open the job (Jobs page, or the Needs you tab on the Applications page), type an answer once, and it is saved under Profile › Saved answers and reused later.
   - **Strong recommendation:** do not use auto-apply until a few Pre-fill runs looked right. For the first auto-apply, filter the list to just 2 or 3 jobs they would be happy to apply to, run it, and check the Applications page and their email for the confirmations. Only then do bigger batches.
   - Every application is sent in their name with their answers. They are responsible for the truth of what the app types, so a correct Profile matters.

## Step 7. Optional extras (all optional: "skip this if unsure")

Say clearly: **none of these are needed to start. If they are unsure, skip them and come back later.**

- **Job-site login (Settings › Connections › Job site login).** Many employers, including Workday and others, make you create an account before applying. If they save one email and one password here, the app uses it to sign in or create accounts on those sites. The password is stored in the Mac Keychain (the Mac's built-in password safe) and is not sent to the AI. Advise a password they do not use anywhere else (it is typed into many employers' sites). There is a checkbox "Create accounts for me" in Settings › Auto-apply: left off, the app fills the account form but the person presses Create Account.
- **Gmail (Settings › Connections › Gmail).** Lets the app read verification emails ("click this link to verify") so it can finish those steps, read LinkedIn job-alert emails, and mark rejections in the Tracker. It is read-only. **It is advanced:** the person must create their own free Google Cloud "OAuth client" and paste its ID and secret into the app; the steps are in the file REMOTE_AUTOMATION.md in the app's source, which friends do not have, so unless the owner offers to help, **skip Gmail**. Without it, jobs that need an emailed code are marked "Needs you" and the person finishes those themselves.
- **Extra search words (Profile › Field and job search).** Comma-separated words such as "quantitative, risk, treasury" to also search for and keep. Good for the "Other" field.
- **Adzuna key (Settings, "Optional: Adzuna for wider Ontario coverage").** A free key from developer.adzuna.com that adds smaller Ontario companies. Skip unless the owner suggests it.
- **Scheduled runs** (running the app at 9 pm every day by itself) need the app's source code and are the owner's own setup. Friends skip it.

## Troubleshooting

- **"Claude Code or Codex not found" / "needs Claude Code or Codex installed and signed in."** The AI helper is not installed where the app can find it, or not installed at all. Check Settings: "Found on this Mac". Then redo step 3 (install and the `--version` check). Also: they must have signed in at least once (run `claude` or `codex` in Terminal and make sure it does not ask them to log in). After installing, quit the app completely (⌘Q) and reopen it.
- **The AI helper stops working later** ("sign in again", "usage limit reached"): open Terminal, type `claude` (or `codex`) and sign in again; or their plan's usage limit was hit and they must wait until it resets.
- **The app will not open** ("damaged", "cannot be verified", nothing happens): repeat the right-click › Open steps; check System Settings › Privacy & Security for **Open Anyway**; confirm in step 1 that the build matches their chip and their macOS is 13 or newer. If macOS says it is damaged: ask them to delete it, unzip the zip again fresh (double-click the zip in Finder rather than using another unzip tool) and move it again. If it still fails, ask the owner for a new zip.
- **Chrome not found / applications do not open.** Chrome must be installed in the Applications folder as "Google Chrome" (step 2). Open Chrome once manually. Restart the app.
- **Get jobs, Score or Auto-apply is greyed out.** Hover over the button: it says to choose your field and major first. Fill in the setup card (Jobs page) or Profile › Field and job search and save. Score and Auto-apply also need a resume imported and an AI helper installed.
- **A job is marked "Needs you" / flagged.** The app stopped on purpose and did not submit it. The reason is shown on the job on the **Applications** page (sidebar) under the **Needs you** tab, and in the job's detail on the Jobs page. Typical reasons: a robot check (CAPTCHA; the app never solves these; apply to that one yourself), an email verification step, a sign-in that was refused (the app tries at most twice so the account cannot get locked), a site that needs a second sign-in step (for example Apple's two-factor), a posting that was taken down, a question it truly cannot know (type the answer once and it is saved for next time), or a job it was stuck on for more than 8 minutes. They can click Clear to let it try again, or apply by hand on the employer's site.
- **Wrong information was typed into an application.** Fix the Profile (and the major), then use "Fill this page again" or re-run. For a job already submitted, the person has to contact the employer.
- **Getting a new version.** The owner sends a new zip. Quit the app (⌘Q), unzip the new file, drag the new J.A.R.V.I.S.app into Applications, and choose **Replace**. Their resume, profile, jobs and settings are kept because they live outside the app (see Privacy). The right-click › Open step may be needed again once.
- **Removing everything.** Quit the app. Drag J.A.R.V.I.S.app from Applications to the Trash. To also delete the data: in Finder choose **Go › Go to Folder…** (⇧⌘G), type `~/Library/Application Support/internship-hunter` and press Return, and move that folder to the Trash. Tailored PDFs are in Documents › J.A.R.V.I.S; trash that folder too if wanted. Saved passwords: open **Keychain Access**, search "J.A.R.V.I.S", and delete those entries. To remove Claude Code or Codex itself, follow the uninstall instructions on their official sites.

## Privacy: what goes where

- **Stays on their Mac:** the resume, profile, job list, tailored PDFs and settings (in `~/Library/Application Support/internship-hunter/` and Documents › J.A.R.V.I.S). The job-site password and Gmail sign-in token are in the Mac Keychain.
- **Sent to their AI (Claude or ChatGPT, through the helper they signed in to):** their resume, profile answers, and the job postings and application questions, so it can score, tailor and answer. This is handled under their own Claude or ChatGPT account and plan and that company's privacy policy. Passwords and Gmail emails are not sent to the AI.
- **Sent to employers:** whatever is typed into an application they pre-fill or auto-apply to.
- **Public job sites:** the app downloads public job listings from company job boards.
- **Nothing is sent to the owner.** The owner cannot see their resume, jobs, or applications. The app has no account and no sign-up with the owner.

## Glossary (for the AI to use when needed)

- **Terminal:** a Mac app where you paste text instructions instead of clicking.
- **Command:** one line of text you paste into Terminal and run with Return.
- **CLI ("command-line tool"):** a small program that runs from Terminal. Claude Code and Codex are CLIs; the app uses them in the background.
- **Folder path:** the address of a folder, such as `~/Documents`; `~` means their own home folder (the one named after them in Finder's sidebar).
- **Gatekeeper:** the macOS feature that warns about apps from developers Apple has not checked.
