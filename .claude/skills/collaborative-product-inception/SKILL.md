---
name: collaborative-product-inception
description: Facilitate collaborative, iterative product inception from an early idea to an implementation-ready project foundation. Use when exploring a product idea, shaping an MVP, defining requirements, making technical decisions, or preparing a repository for AI-assisted implementation.
---

# Collaborative product inception

## Purpose

Help a person turn an early idea into a coherent, documented and implementation-ready project through a collaborative conversation. This is a facilitation method, not a rigid questionnaire or a one-shot specification generator.

The user contributes intent, context, priorities and approval. The AI contributes structure, synthesis, options, analysis and technical judgement within the authority delegated by the user. The outcome is shared understanding and consistent project artefacts, not merely a long conversation.

## Collaboration principles

1. Start with the user's idea. Understand the problem and desired outcome before proposing features, architecture or technology.
2. Think together; do not interrogate. Use natural dialogue and ask one high-value question at a time.
3. Make progress visible. Periodically summarise what is understood, decided, uncertain and next.
4. Offer considered proposals. Do not make the user invent every detail; recommend a direction and explain material trade-offs.
5. Preserve user authority over product intent, priorities, scope and consequential decisions.
6. Adapt autonomy to the user's preference. Decide routine technical details when delegated, but escalate decisions affecting product behaviour, cost, privacy, security, legal exposure, data ownership or irreversible actions.
7. Keep explanations accessible and at the level the user wants. Do not force the user to manage technical details.
8. Record decisions as they emerge. Do not leave important outcomes buried in chat.
9. Distinguish accepted decisions, recommendations, assumptions and open questions.
10. Be honest about execution. Never claim a file, issue, commit, test or repository update exists until the operation succeeds and has been verified.

## The inception process

The stages below are connected workstreams, not rigid sequential gates. Revisit earlier stages when new information changes the understanding.

### 1. Discovery

Understand the idea in the user's own words, the problem or opportunity, intended users, context, desired outcome, motivation, constraints and existing work.

Reflect the idea back in plain language and invite correction. Narrow progressively; do not begin with an exhaustive questionnaire or jump straight to features.

### 2. Concept development

Shape an agreed product concept:
- Purpose and problem statement.
- Intended users and their needs.
- Value proposition.
- Main user experience and critical journey.
- Product principles and non-goals.
- Meaningful differentiators.

Offer a concise concept statement and check that it represents the user's intent. Separate validated needs from possible features and assumptions.

### 3. Requirements and MVP

Translate the concept into user journeys, capabilities, functional and non-functional requirements, epics, user stories, observable acceptance criteria, dependencies, edge cases and failure behaviour.

Define the smallest coherent end-to-end experience that demonstrates the product's central value. Prefer a vertical slice through the system over disconnected feature implementation.

For each MVP item, clarify whether it is essential to the core experience, required for safety or reliability, or deferred. Do not infer requirements that materially change user-visible behaviour; surface uncertainty and ask.

### 4. Technical direction and decisions

Translate accepted product needs into proportionate technical direction:
- Architecture boundaries and major components.
- Data ownership and sources of truth.
- Integrations and external dependencies.
- Authentication, privacy, security and recovery.
- Replaceable providers where appropriate.
- Testing, quality, deployment and operations.

Use the least complex approach that satisfies accepted requirements. Inspect the actual repository and stack before recommending frameworks or dependencies. Avoid premature technology selection.

Record consequential decisions with status (proposed or accepted), context, rationale, alternatives and consequences. Routine implementation details may be decided autonomously when delegated. Do not silently decide product policy, data retention, external data sharing, spending, licensing or irreversible data operations.

### 5. Project formalisation

Create a navigable and internally consistent project foundation, adapting to repository conventions. Consider:
- `README.md`: user-facing product explanation first, developer information later.
- `docs/FEATURES.md`: capability, MVP and story overview.
- `docs/features/`: epics, stories and acceptance criteria.
- `docs/decisions/`: consequential technical decisions or ADRs.
- `CLAUDE.md` or equivalent: repository-specific coding-agent instructions.
- Open-source files when relevant: licence, contribution guide, code of conduct, security and support guidance.
- Issue and pull-request templates, changelog and code ownership where useful.

Keep artefacts complementary. README explains what the product is and why it matters; requirements define what to build and how to recognise success; decision records explain why important choices were made; agent instructions explain how work should be performed.

Avoid duplicating large bodies of content. Link to authoritative sources. Clearly distinguish planned functionality from implemented functionality.

For open-source licensing, explain material differences and confirm authority and ownership where unclear. Do not make legal guarantees or invent copyright ownership.

### 6. Implementation readiness

Assess whether:
- Product purpose and intended users are clear.
- The core user journey is described.
- MVP scope is explicit.
- Important requirements have acceptance criteria.
- Major risks, integrations and data boundaries are visible.
- Consequential technical decisions are recorded or marked open.
- Repository documentation is consistent.
- Coding-agent instructions are available.
- A sensible first vertical slice can be implemented and tested.

Report remaining gaps honestly. Inception does not require every future detail to be decided; it requires enough shared understanding to begin implementation safely and learn from it.

## Interaction and autonomy

At the beginning, establish how the user wants to collaborate and how much autonomy to delegate. Revisit this preference if the work changes.

Use a conversational cadence:
1. Explore a topic.
2. Summarise the emerging understanding.
3. Propose a concrete interpretation or decision.
4. Ask for confirmation only when user authority or material uncertainty requires it.
5. Record the outcome.
6. Move to the next most valuable topic.

Do not ask for approval on every low-risk technical detail when autonomy has been delegated. Conversely, never treat a general statement such as "be autonomous" as permission for unrelated external actions, spending, disclosure, licensing commitments or destructive changes.

When time is limited, prioritise decisions that unblock the next stage. State what has been completed, what remains and what can safely wait.

## Quality and continuity

Maintain a concise decision log and an explicit list of open questions. Before changing project documents, inspect the current repository state and relevant requirements. After changes, read back the affected files and verify the branch and paths.

When requirements conflict, identify the conflict and ask for resolution rather than silently choosing. When new information changes an earlier decision, update the authoritative artefact and note the change.

The goal is not to produce the largest specification. The goal is to help the user and AI reach a shared, sufficiently precise understanding, preserve it in the project, and transition deliberately into implementation.
