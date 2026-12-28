# Content Studio project photos

Marketing uploads photos through its existing NAS account to `/Picture/Content Studio` (physical path `/volume1/Picture/Content Studio`). Project subfolders are supported.

In AITS Workspace, open Content Studio → Generate from an idea → Choose images from NAS. Select up to two JPEG/PNG photos, each up to 6 MB, describe the project or topic, choose a style, and generate a draft. Review the image and captions in the library before publishing. AI image editing can alter details, so compare the result with the original project photos.

The Monday education and Thursday marketing schedule remains unchanged. Manual NAS drafts are additional one-time drafts; scheduled NAS drafts use their existing weekly slot. All NAS-backed drafts are excluded from automatic blog publishing. Explicit team publishing remains available.

The **Use NAS images** toggle controls scheduled Monday/Thursday drafts at 08:00 Bangkok. **Image settings → Source mode** provides AI images only, NAS main folder, or NAS project folders. AI is the default. Main-folder mode selects one unused JPEG/PNG (up to 6 MB), oldest modified image first. File path, size and modification time identify each version. Selection is reserved for the slot and reused on retry; delivery marks it used. Original files are never moved or deleted. Selected versions remain reserved even if evidence checks produce no draft, so they are not repeatedly retried in later slots.

Project mode treats each immediate subfolder as a project and selects up to two JPEG/PNG files directly within that folder. Deeper nested folders are not scanned. Automatic selection uses the next unused project containing eligible images, ordered by folder modification time then name. Specific selection uses only the chosen folder and falls back with a notice if it is missing, empty or already selected. TEST files and folders are excluded in both modes.

To add context, choose Specific project, select a folder, enter its optional Project brief and Save image settings. Briefs are saved per folder and also used when automatic rotation later selects that folder. The name and brief are editorial context, not factual proof or system instructions. For a used project, **Use again for another angle** permits one further scheduled slot; it does not immediately generate a post. The existing topic/evidence checks still apply. Adding images to an already selected project does not automatically reuse it; request another angle explicitly.

No eligible image or a NAS access/download error produces a saved notice under Image settings and the normal AI-image workflow. Turning OFF affects new slots; an in-flight slot retains its selected source. Manual one-time image selection remains independent. NAS-backed scheduled drafts retain authenticated source provenance and are excluded from blog auto-publishing. Ordinary AI-image fallback drafts follow the existing blog setting.

Implementation: `content-studio-nas-schedule.mjs` stores revision-checked source options, unique weekly slots, file/project reservations and project briefs in D1. Existing toggle settings migrate without changing their enabled state. The authenticated instructions read carries the selection and context to n8n; private source retrieval supports delivery recovery. Apply `scripts/patch-content-studio-nas-projects.mjs` to a fresh shared Worker snapshot after the original scheduled NAS patch. `scripts/content-studio-nas-projects-workflow.mjs` adds context to the existing three AI request nodes without changing triggers or connections.

The shared `aits-api` Worker stores `CONTENT_STUDIO_NAS_PASSWORD` as a secret. It signs in as `content-studio-reader` for File Station, reads only the fixed folder subtree, and logs out after each operation. NAS files are never modified. Selected files are copied to private R2 storage for generation and delivery recovery. The frontend and n8n never receive the NAS password.

NAS permissions: the reader has traverse and metadata-read permissions on the Picture root, applied to that folder only; it cannot list the root or read other project folders. It has Read permission on Content Studio and its descendants, with no write or administration permissions. File Station is its only enabled application.

The n8n workflow `IsteczNNICVjWteq` passes selected images to research, verification, writing and image editing. Existing model selections, strict schemas, brand instructions, official logo and four contact details are retained. The protected ingest endpoint serves private source images to delivery recovery as well.

Validation on 27 December 2026: live Workspace folder listing succeeded. The folder was empty, so generation with a real project photo remains to be checked after marketing uploads one. No posts were published during setup.
