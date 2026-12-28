# Content Studio project photos

Marketing uploads photos through its existing NAS account to `/Picture/Content Studio` (physical path `/volume1/Picture/Content Studio`). Project subfolders are supported.

In AITS Workspace, open Content Studio → Generate from an idea → Choose images from NAS. Select up to two JPEG/PNG photos, each up to 3 MB, describe the project or topic, choose a style, and generate a draft. Review the image and captions in the library before publishing. AI image editing can alter details, so compare the result with the original project photos.

The Monday education and Thursday marketing schedule remains unchanged. NAS drafts are additional one-time drafts and are excluded from automatic blog publishing. Explicit team publishing remains available.

The **Use NAS images** toggle also controls scheduled Monday/Thursday drafts at 08:00 Bangkok. It defaults to OFF. When ON, each new slot selects one unused JPEG/PNG (up to 3 MB) directly from the main folder, oldest modified image first. Subfolders and names beginning with TEST followed by a separator are excluded. One image per draft avoids combining unrelated projects. File path, size and modification time identify each upload version. Selection is reserved for the slot and reused on retry; delivery marks it used. Original files are never moved or deleted. Previously selected versions remain reserved even if evidence checks produce no draft, so they are not repeatedly retried in later slots.

No eligible image or a NAS access/download error produces a saved notice under Image settings and the normal AI-image workflow. Turning OFF affects new slots; an in-flight slot retains its selected source. Manual one-time image selection remains independent. NAS-backed scheduled drafts retain authenticated source provenance and are excluded from blog auto-publishing. Ordinary AI-image fallback drafts follow the existing blog setting.

Implementation: `content-studio-nas-schedule.mjs` uses three D1 tables for revision-checked settings, unique weekly slots and file reservations. The authenticated instructions read carries the weekly selection to n8n; private source retrieval supports delivery recovery. Apply `scripts/patch-content-studio-nas-schedule.mjs` only against a fresh shared Worker source snapshot. `scripts/content-studio-nas-schedule-workflow.mjs` patches the existing six n8n nodes without changing its triggers or connections.

The shared `aits-api` Worker stores `CONTENT_STUDIO_NAS_PASSWORD` as a secret. It signs in as `content-studio-reader` for File Station, reads only the fixed folder subtree, and logs out after each operation. NAS files are never modified. Selected files are copied to private R2 storage for generation and delivery recovery. The frontend and n8n never receive the NAS password.

NAS permissions: the reader has traverse and metadata-read permissions on the Picture root, applied to that folder only; it cannot list the root or read other project folders. It has Read permission on Content Studio and its descendants, with no write or administration permissions. File Station is its only enabled application.

The n8n workflow `IsteczNNICVjWteq` passes selected images to research, verification, writing and image editing. Existing model selections, strict schemas, brand instructions, official logo and four contact details are retained. The protected ingest endpoint serves private source images to delivery recovery as well.

Validation on 27 December 2026: live Workspace folder listing succeeded. The folder was empty, so generation with a real project photo remains to be checked after marketing uploads one. No posts were published during setup.
