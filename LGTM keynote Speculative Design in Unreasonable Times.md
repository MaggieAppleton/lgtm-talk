# LGTM keynote: Speculative Design in Unreasonable Times

Nov 16, 2026 · @Maggie Appleton

## Title and abstract

**Speculative Design in Unreasonable Times: doing ****speculative design, making ****thicker interfaces, and our bets on the future of agentic work**

AI capability is changing faster than our design cycles. This talk argues that every designer, not only labs teams, should practise some degree of speculative design: reading the signals, writing down bets, and using our ability to make ideas tangible to show where things are going. It shares the tools GitHub Next uses to do this, and the bets we're currently making: chief-of-staff agents, composable control planes, thicker interfaces for complex decisions, generative UI built from high-quality primitives, and multiplayer by default.

LGTM keynote, Seattle, 7 December 2026. 30 minutes, Q&A. Audience: all of GitHub's designers.

## The argument

The talk makes four claims in order, and each section delivers one.

1. **The ground is moving.** Capability, speed and cost are changing fast enough that any design anchored on today's limits has a short shelf life.
2. **Everyone needs to take on speculative-designer mindsets and practices.** Track signals, write down theories and bets, extrapolate their effects, prototype them, and let go of old ideas quickly. Not everyone needs to stop and do it full time; everyone should keep their heads up.
3. **Run the method on our own field and it points at a gap.** Agent interfaces are designed for simple tasks, while the capability curves say agents will soon take on problems far too complex for chat. GitHub Next's bets show what designing for that looks like.
4. **So here is a practice and a problem.** The practice: speculative-design tactics. The problem: interfaces for complex reasoning and difficult decisions, designed for groups, with translation layers between human and agent.

The talk follows its own method: read the signal, think it through, make a bet tangible, then hand it to the audience. The call to action is what the method produces when we run it on agent interfaces.

## Core message and tone

**Thesis:** every designer should practise some degree of speculative design, given the pace of generative development. The takeaway is a practice (speculative-design tactics) and a problem (interfaces for complex reasoning, for groups, with translation layers).

What to say:

- Acknowledge that most of the room isn't on a labs team. Core github.com work, cleanup and design-system maintenance are necessary, and nobody needs to drop them.
- Designers have a superpower here: making ideas visible, and therefore understandable. Speculative design is that skill pointed at the future.
- The gap isn't understanding AI. It is appreciating the degree and pace of change.
- Raise the level of the question. Not "should this interface have a component?" but "do we expect this feature to be useful in six months?" and "do we expect people to be using github.com the same way in a year?"
- Scout mindset over ostrich. Reality doesn't care about our preferences. There is no point wishing a project stays relevant; what matters is an accurate read of reality and acting on it.

What not to say:

- Never say github.com is dead. People spend their whole day on it.
- Don't explain things they already know. The design team already does heavy agentic work and prototyping, with a culture and infrastructure for continuous learning.
- Don't predict what happens to their specific projects. Give them the tools to make that read themselves.

## Outline

Four sections, in this order. Set timings after the first run-through.

| # | Section | Method step | What it does | Main source |
| --- | --- | --- | --- | --- |
| 1 | A weird time | Read the signal | Gives a grounded picture of agent capability now: task length, speed and cost | New charts, plus the futures cone from Fortune-Telling |
| 2 | The speculative-designer toolkit | Think it through | Tactics for reading where things are going | Fortune-Telling |
| 3 | Running the method on our own field | Make a bet tangible | One bet worked through in full, then two quick bets | Planning with Agents, plus Next prototypes |
| 4 | Your turn | Hand it over | A practice and a problem to work on | New |

If time runs short, move faster through the section 2 tools first, then shorten the multiplayer bet.

## Key points by section

### 1. A weird time

- Open by naming the structure: this talk is a speculative design exercise, and you'll do one at the end.
- This is an unprecedented time in every domain, and software engineering and design are feeling it first.
- Goal for this section: they leave with an accurate, grounded picture of where agent capability is and how fast it is moving.
- Show the pace-of-change charts: how long a task agents can complete, how fast they run, and what a fixed level of capability costs.
  - Use Steve Krouse and Dwarkesh and METR charts and data here
- Use the futures cone: possible, plausible, probable, preferable. It is a tool for seeing that there are many futures, and for thinking about them in the abstract. Extraordinary acceleration in access to intelligence and compute is one plausible future, not a guaranteed one.
- Expect the next few years to get very weird. Personally becoming a mild prepper, but I won't get into speculation on when the electrical grid goes down.
- Bridge slide: what the trends change for design. Agents work for longer, labour gets cheap, generation gets fast, and one person runs many agents.
- The consequence: model the future continuously, and don't anchor on the current moment.
- Acknowledge that this is hard and unlike how design and engineering have been done before.

### 2. The speculative-designer toolkit

- Adopt a scout mindset: engage with forecasting, don't opt out, and don't be an ostrich. Reality doesn't care about our preferences, so an accurate read of what's happening beats wishing a project stays relevant.
- **Track weak signals.** Small indicators from prototypes, papers, hot takes and investment. Reuse one chain from Fortune-Telling.
- **Write down theories and bets, and track themes.** Concrete and public, so they can be wrong.
- **Extrapolate to second- and third-order effects.** Reuse the always-on agents example: CAPTCHAs, advertising, machine-first websites.
- **Split.** Break a thing into component pieces and theorise about each alone. Reuse the sandbox, memory, permissions, initiative example.
- **Maximise and minimise.** What if there were 100,000 agents, or agent labour were free?
- **Make it tangible.** Ask: if this is true, what could I make that lets others feel that future? Show Soren Iverson's satirical pieces.
- **Prototype a lot and let go quickly.** This is how GitHub Next works day to day.

### 3. Running the method on our own field

- Open with the gap. Today's agent demos are simple tasks: plan me a trip to Tokyo, order my groceries. If agents are going to unlock much more intelligence for us, we need interfaces for reasoning over complex problems and large amounts of data. Software development is the perfect test case.
- Walk one bet through the method in full, naming the section 2 tools as you use them:
  - Signal: the capability charts. Agents are completing longer and longer tasks.
  - Second-order effect: the bottleneck moves to human comprehension and decision-making over agent output.
  - Third-order effect: interfaces for reasoning and translation become some of the most valuable design work there is.
  - Bet, then the prototypes.
- Then two quick bets.
- Next's work is evidence for the method, not the point of the talk. Frame it as "here's what we found when we did this".

### 4. Your turn

- Bridge: the method pointed us at a gap. Now hand them a practice and a problem.
- **A practice.** Speculative-design tactics they can use alongside core work: keep a signals log, write one bet a quarter, make one artefact from the future a quarter. Not everyone needs to become a labs team; everyone should keep their heads up.
- **Honest questions.** Is this feature still useful in six months? How will people be using github.com in a year? Be honest, and act on the answer.
- **A problem worth working on.** Interfaces for complex problem solving and difficult decisions, and for reasoning over large amounts of data. Environments where humans can do harder kinds of thought: better tools for thought. Design for groups, not just individuals. Not enough people are working on this.
- **The open question:** what primitives do we need to compose powerful decision-making and reasoning interfaces?
- One line on the role shift: from whole interfaces to the pieces, systems and rules they're called from, plus reinforcement learning, hill climbing, and skills and databases as reference. They hear this a lot, so keep it brief.
- Close on translation: where does a human see the agent's way of seeing, and what translation layer could we build instead?

## The bets

Three bets: one worked through in full, two quick. Chat-as-entry-point now sits inside bet 1, composable control planes inside bet 2, and generative UI is merged into bet 1.

| # | Bet | Depth | Signal | What to show |
| --- | --- | --- | --- | --- |
| 1 | Complex decisions need thicker interfaces, composed from high-quality primitives | Worked example | Capability charts; plan mode today: dozens of questions, then a wall of Markdown | Shadow tuner, state machine, retry report, the before-and-after prototype, an agent failing at a diagram, and new demos of agents crafting a decision interface for one specific problem |
| 2 | One chief-of-staff agent fronts many sub-agents, through a composable control plane | Quick | Desktop's new projects feature, and evidence of people working this way | Chief-of-staff interfaces, Hive demo video |
| 3 | Collaboration first: assume multiplayer from the start, real-time and asynchronous | Quick | Coordination debt from Zero Alignment: merge conflicts, duplicated work, unreviewable PR stacks | Multi-person decision-making in Chopin. Reforge (formerly NextHub) as a mention at most |

### Lines to land for each bet

1. **Thicker interfaces for complex reasoning.** Chat is flexible, which makes it a good entry point, and threads and chat are what the market is asking for today. But a chat session is the wrong interface for complex decisions with large knock-on effects. We see agents through a keyhole, and we show humans and agents the same artefacts. Agents should do far more labour to build rich interfaces for human reasoning, including choosing the best format for their work. Most problems will be served by a pre-established interface; some will need a bespoke one generated on the fly. Either way it is built for one decision, from high-quality primitives. The blocker is that agents have poor visual reasoning and visual explanation skills. State the timing as a dated bet: fixed within one or two model generations. The core idea to land: we should be working with decisions and reports from agents, not chats. Show an agent crafting a complex decision interface to solve one specific problem or decision.
2. **Chief of staff, composable control plane.** You talk to one main agent. It spins up sub-agents, manages their progress, and builds decision-making interfaces for you. Credit the Desktop team: projects is a promising step this way. It cannot be one agent control plane to rule them all; it has to be a composable ecosystem. Hive (formerly AIDE) shows a control plane composed almost entirely of plugins.
3. **Multiplayer.** GitHub is all about collaboration, so it should be collaboration first. Show what becomes possible when you assume multiplayer from the start: several people making a decision together in Chopin. This is a very deep well of problems we should be exploring. Multiplayer includes good asynchronous work, not everything real-time. Design for groups, not just individuals. Reforge (formerly NextHub) gets a mention at most.

## Prototypes and assets to make

One new build carries the most weight; everything else is recording, capturing or reusing.

| Priority | Asset | Serves | Work needed |
| --- | --- | --- | --- |
| 1 | **Before-and-after decision prototype.** One consequential engineering decision shown as chat text, then as a rich interface built for that decision, then with its component primitives labelled. Example: collapsing 40 greys into 8 tokens | Bet 1 and section 4 | New build |
| 1b | Agent-crafted decision interface demos. An agent takes one specific problem or decision and returns a bespoke decision interface or report instead of a chat reply. Shows decisions and reports, not chats. Example: batching notifications | Bet 1 | New build |
| 2 | Chief-of-staff interfaces: one main agent, sub-agent progress, decision cards | Bet 2 | Existing prototype, record a clip |
| 3 | Hive demo video, one or two slides | Bet 2 | Record or source from the Hive team |
| 4 | Chopin clip of several people making a decision together | Bet 3 | Record in Chopin |
| 5 | Pace-of-change charts, redrawn in the talk's style | Section 1 | Build from current data |
| 6 | An agent failing at a visual explanation | Bet 1 | Screenshot, or results from the visual-explanation benchmark work |
| 7 | GitHub Desktop screenshots: threads and chat, and the projects feature | Bets 1 and 2 | Screenshot |
| 8 | Evidence of people using the chief-of-staff model | Bet 2 | Collect posts or usage examples |
| 9 | Soren Iverson pieces | Section 2 | Reuse from Fortune-Telling |
| 10 | Shadow tuner, state machine and retry report clips | Bet 1 | Reuse from Planning with Agents |
| 11 | Futures cone and toolkit slides | Sections 1 to 3 | Reuse from Fortune-Telling |
| 12 | The practice slide: signals log, one bet a quarter, one artefact a quarter | Section 4 | New slide |

### Spec for the priority 1 prototype

- Two decisions, both in designers' language, on an invented product rather than Primer so nobody checks the numbers.
- **Before and after (prototype 1): collapse 40 greys into 8 tokens.** View 1: the decision as a long chat message. View 2: swatch clusters to merge, a live count of affected components, contrast pass or fail, before-and-after screens. View 3: the same interface with each component outlined and named as a primitive.
- **Agent-built interface (prototype 1b): batch notifications.** An agent turns the question into a bespoke interface: a simulated day of notifications, a batching-window slider, and interruptions per person per day. The Margin storyboard work for Chopin may be reusable here.
- View 3 of the greys demo sets up the close: tokens are primitives, and primitives are what designers now design.

## Charts for section 1

Figures checked against the source pages on 25 November 2026. Screenshot the charts live just before the talk.

| Chart | Figure | Source | Confidence |
| --- | --- | --- | --- |
| Task length agents complete half the time | Doubling about every 7 months since 2019 (196 days); about 4 months since 2023 (131 days); about 3 months since 2024 (89 days) | [METR, Time Horizon 1.1](https://metr.org/blog/2026-01-29-time-horizon-1-1/), Jan 2026 | High |
| Latest model measured | Claude Mythos Preview, about 17 hours at 50% (wide error bars). METR says above 16 hours is unreliable, and its page is no longer actively updated | [METR time horizons](https://metr.org/time-horizons/), last updated Sept 2026 | Moderate |
| Cost of a fixed level of capability | About 13× cheaper a year since 2023 (47% a quarter) | [Epoch, The Plunging Price of Thought](https://epoch.ai/publications/the-plunging-price-of-thought), Sept 2026 | High |
| Same, other estimates | 5–10× a year (frontier models); 40× a year for GPT-4-level science questions | [Gundlach et al.](https://arxiv.org/abs/2511.23455), 2025; [Epoch data insight](https://epoch.ai/data-insights/llm-inference-price-trends), Mar 2025 | High; methods differ |
| Speed | Output-speed-over-time chart exists; values not yet read. Speed is now ranked by time per task | [Artificial Analysis trends](https://artificialanalysis.ai/trends) | Moderate |

Three cautions for the wording:

- Call these capability and cost trends. "Scaling laws" means something narrower in machine learning.
- The task-length chart measures software tasks at a 50% success rate. It is not a measure of intelligence doubling.
- Cheaper capability does not mean smaller bills, because frontier use tends to consume the savings.

Still open: no Steve Krouse chart on AI pace turned up, and no Dwarkesh-authored chart. His 13 November post, ["Why I now expect superintelligence by 2030"](https://www.dwarkesh.com/p/rsi), is unread and may have one. Which pieces did you mean?

Chief-of-staff evidence for bet 2: [GitHub Agent HQ](https://github.blog/news-insights/company-news/welcome-home-agents/) (Oct 2025), [Cursor 2.0](https://cursor.com/blog/2-0) (Oct 2025), [Antigravity's Manager view](https://developers.googleblog.com/build-with-google-antigravity-our-new-agentic-development-platform/) (Nov 2025), [the Codex app](https://openai.com/index/introducing-the-codex-app/) (Feb 2026), [Claude Code agent teams](https://code.claude.com/docs/en/agent-teams), [Addy Osmani on orchestrators](https://addyosmani.com/blog/code-agent-orchestra/) (Mar 2026), and the Mayor in [your Gas Town post](https://maggieappleton.com/gastown).

Toy launch demos for the section 3 opener: [Operator](https://openai.com/index/introducing-operator/) (groceries, a Rome tour), [Project Mariner](https://techcrunch.com/2024/12/11/google-unveils-project-mariner-ai-Agents-to-use-the-web-for-you) (a Safeway cart), [Comet](https://hub-prod.perplexity.ai/hub/blog/introducing-comet) (buying a forgotten item). None was literally a Tokyo trip.

## Coverage check

Every point from the planning conversation has a home, apart from the two listed under the table.

| Point you wanted | Where it lives |
| --- | --- |
| Every designer should practise some degree of speculative design | Abstract; the argument, claim 2; core message; section 4 |
| Not everyone is on a labs team; core github.com and design-system work is necessary | Core message; section 4 |
| Designers' superpower: making ideas tangible and visible | Core message; section 2, make it tangible |
| A grounded, accurate picture of agent capability: task length, speed, cost | Section 1 |
| Tangible methods, skills and tactics, not a Next showcase | Sections 2 and 4; section 3 framing |
| The gap is appreciating the degree and pace of change, not understanding AI | Core message; section 1 |
| Don't tell them what they already know about agentic work and prototyping | Core message, what not to say |
| Raise the level of the question: useful in six months? github.com in a year? | Core message; section 4 |
| Scout mindset, not ostrich; reality doesn't care about preferences | Core message; section 2 |
| Never say github.com is dead | Core message, what not to say; risks |
| Can't speak to their specific projects | Core message, what not to say |
| Pace-of-change graphs | Section 1 |
| Unprecedented time, felt first in software and design; next years get weird | Section 1 |
| Modelling possible futures; acceleration as one plausible future; no safety content | Section 1, futures cone |
| Don't anchor on the current moment; model the future continuously | Section 1, closing beat |
| What's changing and which assumptions it breaks | Section 1, bridge slide |
| Acknowledge this is extremely difficult and new | Section 1 |
| All the toolkit items: weak signals, bets and themes, second- and third-order effects, split, maximise and minimise, make it tangible, prototype and let go | Section 2; reused by name in section 3 |
| Soren Iverson | Section 2 |
| Surface Next's current theories and assumptions | Section 3; the bets |
| Agent demos solve toy problems (Tokyo trip, groceries); we need interfaces for complex problems and large data | Section 3 opener |
| Chat is an easy, flexible entry point; push out to specific interfaces | Bet 1 |
| Show the Desktop app as the threads-and-chat world the market asks for | Bet 1 |
| Thicker interfaces; the keyhole; same artefacts for humans and agents | Bet 1 |
| Chat sessions are wrong for complex, consequential decisions | Bet 1 |
| Agents do more labour, and choose the best format for their work | Bet 1 |
| Generative UI: most problems pre-established, some bespoke | Bet 1 |
| Agents' poor visual reasoning as the blocker | Bet 1 |
| Chief-of-staff model; Desktop projects feature; usage evidence | Bet 2 |
| No single control plane to rule them all; a composable ecosystem; Hive | Bet 2 |
| Design for groups, not just individuals | Bet 3; section 4 |
| Interfaces for complex problem solving, difficult decisions, reasoning over large data | Section 4, a problem worth working on |
| Better tools for thought; environments for harder kinds of thought | Section 4 |
| Which primitives do we need for decision-making and reasoning interfaces? | Section 4 |
| Role shift to pieces, systems and rules; RL, hill climbing, skills and databases | Section 4, one line |
| Where does a human see the agent's way of seeing; what translation layers could we build? | Section 4, close |
| Prototypes that make the points tangible | Prototypes section |
| Decisions and reports from agents, not chats; agents crafting decision interfaces for one problem | Bet 1; prototypes 1 and 1b |

## Open questions and risks

Three decisions and two data tasks are still open, and four risks need managing.

- [ ] Can the Margin storyboard's synthetic notification logs be reused for the batching demo?
- [ ] What evidence of chief-of-staff adoption do you already have, and what needs collecting?
- [ ] Can the Hive team supply a clip, or do you record it?
- [ ] Screenshot the METR, Epoch and Artificial Analysis charts live before the talk.
- [ ] Find a verified source for agent speed, so section 1 covers speed as well as task length and cost.

**Risk: time.** Section 4 carries a practice, honest questions, a problem, an open question and a close. Check its length in the first run-through, and keep each beat to one slide.

**Risk: the generative UI timing.** "Fixed within one or two model generations" is unverified. Present it as a dated bet, which is what section 2 tells the audience to do.

**Risk: tone on the Desktop app.** Showing it as today's threads-and-chat world works if the projects credit comes in the same breath.

**Risk: tone on github.com.** Questions like "will people use github.com in a year?" can sound like "your work doesn't matter" to people who maintain it. Pair them with the acknowledgement that core work is necessary, and frame them as questions to ask honestly, not predictions.
