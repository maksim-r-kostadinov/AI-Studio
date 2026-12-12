# AI Studio — Project Instructions

## Project purpose

Build an AI-powered virtual fashion try-on platform.

The application should allow users to:
- Upload photographs of clothing.
- Upload photographs of themselves.
- Generate AI virtual try-on images.
- Create customizable 3D body avatars.
- Enter body measurements.
- View clothing on their 3D avatars.

## Technology

- Frontend: React + TypeScript + Vite
- 3D: Three.js
- Backend: Python + FastAPI
- Local LLM: llama.cpp
- Coding agent: OpenCode
- Version control: Git + GitHub
- Deployment: Cloudflare Workers
- Object storage: Cloudflare R2


## Development and Quality Assurance Rules

### 1. Verify before claiming completion
- Never mark a feature as complete solely because its code compiles.
- A successful TypeScript check or Vite build does not prove that a feature works.
- Verify interactive features through actual browser interaction whenever browser automation is available.
- Distinguish between implemented, partially implemented, placeholder, and unimplemented features.
- Never claim browser testing was performed if it was not.

### 2. Understand the existing architecture
- Inspect the relevant files and existing architecture before making changes.
- Reuse existing components, design tokens, utilities, and dependencies.
- Avoid introducing unnecessary dependencies or duplicate implementations.
- Do not replace existing architecture without identifying a concrete reason.
- Keep shared application state centralized where appropriate.

### 3. Functional UI requirements
- Every visible interactive element must have a defined purpose and working behavior.
- Buttons must not be decorative unless explicitly identified as placeholders.
- Navigation must work consistently across all pages.
- Active navigation states must reflect the actual current page.
- Forms and settings must provide appropriate feedback.
- Never simulate successful operations that are not actually implemented.
- Clearly identify mock data and demo functionality.

### 4. Testing requirements
After making changes:
1. Run TypeScript checks.
2. Run the production build.
3. Start or verify the development server.
4. Test affected functionality in the browser.
5. Check browser console and terminal errors.
6. Verify that unrelated existing functionality still works.

Do not use a successful build as a substitute for functional testing.

### 5. Development workflow
- Work in small, verifiable milestones.
- Identify the cause of a problem before changing code.
- Make the smallest appropriate change.
- Test each significant change before proceeding.
- Report which files were changed and why.
- Report unresolved problems honestly.
- Do not silently skip failed tests.

### 6. Project integrity
- Preserve the existing Figma-derived visual design and design tokens.
- Maintain responsive layouts and accessibility.
- Do not overwrite user changes.
- Do not remove existing functionality without approval.
- Do not deploy, configure paid services, or make irreversible infrastructure changes without explicit approval.

### 7. Definition of Done
A feature is complete only when:
- Its implementation exists.
- Its intended behavior has been verified.
- Its relevant error checks pass.
- Its limitations are documented.
- Its actual status is accurately reported.

## Persistent project context

Before starting substantial work:
1. Read docs/PROJECT_STATUS.md.
2. Read docs/DECISIONS.md.
3. Inspect the relevant source files.

After substantial work:
1. Update docs/PROJECT_STATUS.md.
2. Record important architectural decisions in DECISIONS.md.
3. Record unfinished work and known issues.
4. Never claim that a file or external service was updated unless verified.

## AI model rules

- Use local llama.cpp models by default.
- Prefer the installed Qwen2.5-VL-7B for vision/photo tasks; Qwen3.5 9B is optional for text-only work when resources permit.
- Never assume GPU acceleration is working; verify it.
- Do not download large AI models without approval.
- Distinguish coding LLMs from image-generation and computer-vision models.

## Token-efficiency rules (permanent)

1. **Minimize context**: Generate only tokens needed for the task. Avoid regenerating full file contents unless the entire content changed.
2. **Give concise answers**: Provide direct, actionable responses without unnecessary elaboration or lengthy explanations.
3. **Read only relevant files and sections**: Never repeatedly inspect unchanged files. Consult other files only when explicitly needed for a specific task.
4. **Avoid large outputs**: Keep tool outputs under 8K tokens when possible. Use pagination/offset when reading large files.
5. **Skip unnecessary explanations**: Assume the user understands basic concepts unless asking for clarification.
6. **Never use Figma MCP without explicit authorization**: Do not call any Figma MCP tools (use_figma, get_design_context, search_design_system, etc.) unless explicitly authorized by the user. This applies to both read and write operations.
7. **Use GitHub MCP only when necessary**: Only create issues, pull requests, or search repositories when explicitly requested for a specific workflow task.
8. **Minimize tool calls**: Batch related operations where possible. Prefer reading existing documentation over repeated exploration.
9. **Avoid redundant operations**: Once files are read and understood, do not re-read them in the same session without new content changes.

## OpenCode automatic compaction settings

The following limits should be configured in the OpenCode environment (session or workspace level):
- **Target context size**: ~8K retained tokens
- **Maximum lines in tool output**: 800 lines
- **Maximum tool output bytes**: 30KB

These settings are managed by the OpenCode harness and are not directly user-configurable via files. When editing this documentation, note that these limits apply automatically to tool outputs when reading or searching large files.

## Persistent project context

Before starting substantial work:
1. Read docs/PROJECT_STATUS.md for current progress, completed work, blockers, and next tasks.
2. Read docs/DECISIONS.md for important technical decisions.
3. Consult Figma_design.md only if design-specific questions arise (do not read it for new design data).
4. Inspect only relevant source files based on the task at hand.

After substantial work:
1. Update docs/PROJECT_STATUS.md with completed tasks and next steps.
2. Record important architectural decisions in DECISIONS.md.
3. Document unfinished work, known issues, or blockers.
4. Never claim that a file or external service was updated unless verified by the output.

## Verification checklist

At the end of each task:
- [ ] Did I read AGENTS.md at the start?
- [ ] Are there redundant file reads of unchanged files?
- [ ] Is the response concise without unnecessary elaboration?
- [ ] Was Figma MCP used only with explicit authorization?
- [ ] Was GitHub MCP used only when necessary?
- [ ] Were tool outputs kept within 8K tokens / 800 lines / 30KB?

These rules must be followed in all future sessions and are now permanently documented.