# Content Studio project photos

Marketing uploads photos through its existing NAS account to `/Picture/Content Studio` (physical path `/volume1/Picture/Content Studio`). Project subfolders are supported.

In AITS Workspace, open Content Studio → Generate from an idea → Choose images from NAS. Select up to two JPEG/PNG photos, each up to 3 MB, describe the project or topic, choose a style, and generate a draft. Review the image and captions in the library before publishing. AI image editing can alter details, so compare the result with the original project photos.

The Monday education and Thursday marketing schedule remains unchanged. NAS drafts are additional one-time drafts and are excluded from automatic blog publishing. Explicit team publishing remains available.

The shared `aits-api` Worker stores `CONTENT_STUDIO_NAS_PASSWORD` as a secret. It signs in as `content-studio-reader` for File Station, reads only the fixed folder subtree, and logs out after each operation. NAS files are never modified. Selected files are copied to private R2 storage for generation and delivery recovery. The frontend and n8n never receive the NAS password.

NAS permissions: the reader has traverse and metadata-read permissions on the Picture root, applied to that folder only; it cannot list the root or read other project folders. It has Read permission on Content Studio and its descendants, with no write or administration permissions. File Station is its only enabled application.

The n8n workflow `IsteczNNICVjWteq` passes selected images to research, verification, writing and image editing. Existing model selections, strict schemas, brand instructions, official logo and four contact details are retained. The protected ingest endpoint serves private source images to delivery recovery as well.

Validation on 27 December 2026: live Workspace folder listing succeeded. The folder was empty, so generation with a real project photo remains to be checked after marketing uploads one. No posts were published during setup.
