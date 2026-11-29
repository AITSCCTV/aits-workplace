# Content Studio website blog connection

The Workspace library has a persistent Thai/English blog auto-publishing switch. It starts OFF. Only drafts created after the most recent enable time are eligible. Existing drafts are never backfilled. OFF pauses queued work; a request already sent to WordPress may complete. Facebook and Instagram remain separate manual review/publish operations.

## Deployment

1. Apply `migrations/content-studio-blog.sql` to the shared `aits-db` database.
2. Patch a freshly downloaded `aits-api` bundle with `scripts/patch-content-studio-blog.mjs`. Preserve its bindings and schedules. Its existing scheduled handler processes one blog job per invocation. Deploy the Workspace gateway and frontend normally.
3. Install `wordpress/aits-content-studio` on aitscctv.com. It adds an authenticated, narrowly scoped REST connection, not a general WordPress administration credential.
4. In the active AITS Public UI theme's `inc/routes.php`, after the ABSPATH guard add `define('AITS_UI_DYNAMIC_DATA', true);`. In `aits_ui_data`, replace the return with:

```php
return apply_filters('aits_ui_dynamic_data', is_string($value) ? json_decode($value, true) : array(), $name);
```

This hook merges newly published English translations into the existing article archive, route manifest, language links, SEO metadata and sitemap. Thai stays a native WordPress post. Existing content is preserved. Retain the hook when updating the theme.

5. A WordPress administrator opens Settings → Content Studio and creates the connection token. Save it as a **secret** named `CONTENT_STUDIO_WORDPRESS_TOKEN` on **aits-api**, not in the browser frontend, GitHub, n8n or the gateway. WordPress stores only its SHA-256 hash. Replacing it invalidates the previous token.
6. Check the connection from Content Studio. Leave the switch OFF until the team wants future generated articles to publish automatically.

## Processing

The shared Worker reads the already generated Thai SEO article and branded JPEG from the draft library. It translates the article to English with the existing `OPENAI_DIRECT_API_KEY`, using `gpt-6.1-sol` at low reasoning effort (overridable by `CONTENT_STUDIO_BLOG_TRANSLATION_MODEL`). No new research or social captions are generated. The English result is cached before delivery retries. Generated HTML is escaped and a limited Markdown subset rendered; WordPress sanitizes HTML again.

WordPress creates a draft first, saves its image and English metadata, then publishes the complete article. A database lock and stable draft identifier make repeated deliveries return the same post. The API cannot edit unrelated posts or change users/settings. Publication links and failures are retained separately in `content_studio_blog_jobs`; social publication records are untouched. Errors retry with backoff, at most five attempts. Inspect WordPress for a published post before manually retrying a job with an ambiguous result.

## Validation

Use a current Node runtime with `node --test backend/tests/content-studio-blog.test.mjs backend/tests/studio.test.mjs`. Tests use real SQLite and mocked external services. PHP source is compatible with PHP 7.4. `/status` checks authentication and the theme hook; `/articles` supports `mode: validate` (no writes) and `mode: draft` (unpublished) for integration testing. Never use `publish` for connection testing. A successful status check alone does not prove an end-to-end article upload.
