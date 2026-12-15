// Traceability: REQ-016
import { AuthError, RelayError } from "@relay/core";
import type {
  AdapterContext,
  AuthorizeRequest,
  AuthorizeResult,
  ConnectResult,
  ExchangeRequest,
  MediaBlob,
  OAuthTokens,
  PlatformAdapter,
  PlatformLimits,
  ProfileInfo,
  PublishInput,
  PublishResult,
} from "@relay/core";
import { mockProfile, mockPublish, mockScopes } from "../mock.js";
import {
  asObject,
  authHeaders,
  formBody,
  getString,
  oauthTokensFrom,
  providerFetch,
  scopesFrom,
} from "./http.js";

const AUTHORIZE_URL = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
const POSTS_URL = "https://api.linkedin.com/rest/posts";
const IMAGES_URL = "https://api.linkedin.com/rest/images";
const VIDEOS_URL = "https://api.linkedin.com/rest/videos";
const DOCUMENTS_URL = "https://api.linkedin.com/rest/documents";
const ORGANIZATION_ACLS_URL = "https://api.linkedin.com/v2/organizationalEntityAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED";
const ORGANIZATIONS_URL = "https://api.linkedin.com/v2/organizations";

/** Pin a tested LinkedIn version; upgrade deliberately, never silently. */
const API_VERSION = "202608";
const SCOPES = ["openid", "profile", "w_member_social"] as const;
const PAGE_SCOPES = ["openid", "profile", "r_organization_admin", "w_organization_social", "r_organization_social"] as const;
const VIDEO_POLL_LIMIT = 60;
const VIDEO_POLL_INTERVAL_MS = 2000;

function linkedinHeaders(accessToken: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...authHeaders(accessToken),
    "LinkedIn-Version": API_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    ...extra,
  };
}

function personUrn(account: { externalId?: string; id: string; handle: string }): string {
  if (account.externalId) return `urn:li:person:${account.externalId}`;
  if (account.id.startsWith("urn:li:person:")) return account.id;
  return `urn:li:person:${account.handle}`;
}

function organizationUrn(account: { externalId?: string; id: string; handle: string; organizationUrn?: string }): string {
  if (account.organizationUrn) return account.organizationUrn;
  if (account.externalId) return `urn:li:organization:${account.externalId}`;
  if (account.id.startsWith("urn:li:organization:")) return account.id;
  return `urn:li:organization:${account.handle}`;
}

function postUrl(postId: string): string {
  return `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}/`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rawRequest(
  ctx: AdapterContext,
  label: string,
  url: string,
  init: RequestInit,
): Promise<{ body: unknown; headers: Headers }> {
  let response: Response;
  try {
    response = await ctx.fetch(url, init);
  } catch (cause) {
    throw new RelayError(`${label} could not reach LinkedIn: ${String(cause)}`, "provider_network_error", cause, 502);
  }
  let text = "";
  try {
    text = await response.text();
  } catch {
    text = "";
  }
  let body: unknown;
  try {
    body = text.trim() ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const object = asObject(body);
    const message =
      getString(object, "message") ??
      getString(asObject(object?.error), "message") ??
      (typeof body === "string" && body.trim() ? body.trim() : `HTTP ${response.status}`);
    if (response.status === 401) throw new AuthError(`${label}: ${message}`, { status: response.status, body });
    throw new RelayError(
      `${label}: ${message}`,
      "provider_error",
      { status: response.status, body },
      response.status >= 400 && response.status < 500 ? response.status : 502,
    );
  }
  return { body, headers: response.headers };
}

export class LinkedInAdapter implements PlatformAdapter {
  readonly platform = "linkedin" as const;

  readonly limits: PlatformLimits = {
    platform: "linkedin",
    displayName: "LinkedIn",
    maxTextLength: 3000,
    maxParts: 1,
    maxMediaPerPost: 1,
    maxVideosPerPost: 1,
    maxMediaWithVideo: 1,
    requiresMedia: false,
    maxImageBytes: 20 * 1024 * 1024,
    maxVideoBytes: 500 * 1024 * 1024,
    maxDocumentBytes: 100 * 1024 * 1024,
    allowedImageTypes: ["image/jpeg", "image/png", "image/gif"],
    allowedVideoTypes: ["video/mp4", "video/quicktime"],
    allowedDocumentTypes: ["application/pdf"],
    mediaUpload: "direct",
    notes: "One LinkedIn post per draft; text up to 3,000 characters and one image, video or PDF document. A personal profile and an approved Company Page use separate accounts and scopes.",
  };

  isConfigured(ctx: AdapterContext): boolean {
    const credentials = ctx.credentials("linkedin");
    return Boolean(credentials.clientId && credentials.clientSecret);
  }

  isLive(ctx: AdapterContext): boolean {
    return !ctx.forceMock && this.isConfigured(ctx);
  }

  async authorize(ctx: AdapterContext, req: AuthorizeRequest): Promise<AuthorizeResult> {
    if (!this.isLive(ctx)) return { kind: "mock", profile: mockProfile("linkedin"), scopes: mockScopes("linkedin") };
    const { clientId } = ctx.credentials("linkedin");
    if (!clientId) throw new RelayError("LinkedIn client id is missing", "linkedin_credentials_missing");
    const url = new URL(AUTHORIZE_URL);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", req.redirectUri);
    url.searchParams.set("state", req.state);
    url.searchParams.set("scope", (req.actor === "organization" ? PAGE_SCOPES : SCOPES).join(" "));
    return { kind: "redirect", url: url.toString() };
  }

  async exchange(ctx: AdapterContext, req: ExchangeRequest): Promise<ConnectResult> {
    const { clientId, clientSecret } = ctx.credentials("linkedin");
    if (!clientId || !clientSecret) {
      throw new RelayError("LinkedIn client id and secret are required", "linkedin_credentials_missing");
    }
    const tokenBody = await providerFetch(ctx, "LinkedIn token exchange", TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody({
        grant_type: "authorization_code",
        code: req.code,
        redirect_uri: req.redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    const tokens = oauthTokensFrom(tokenBody, ctx.now());
    const requestedScopes = req.actor === "organization" ? PAGE_SCOPES : SCOPES;
    const grantedScopes = scopesFrom(tokenBody, []);
    if (req.actor === "organization") {
      const missing = ["r_organization_admin", "w_organization_social"].filter((scope) => !grantedScopes.includes(scope));
      if (missing.length > 0) {
        throw new RelayError(
          "LinkedIn did not grant the organization permissions required to publish as a Page. Confirm that LinkedIn has approved Community Management API access for this app, then start the Page connection again.",
          "linkedin_page_scope_missing",
          { missing },
          403,
        );
      }
    }
    const profileBody = await providerFetch(ctx, "LinkedIn userinfo", USERINFO_URL, {
      headers: authHeaders(tokens.accessToken),
    });
    const profileObject = asObject(profileBody) ?? {};
    const externalId = getString(profileObject, "sub");
    if (!externalId) throw new RelayError("LinkedIn userinfo did not return a subject", "linkedin_profile_missing");
    const name = getString(profileObject, "name") ?? getString(profileObject, "given_name") ?? externalId;
    let profile: ProfileInfo = {
      externalId,
      handle: getString(profileObject, "preferred_username") ?? externalId,
      displayName: name,
      ...(getString(profileObject, "picture") ? { avatarUrl: getString(profileObject, "picture") } : {}),
    };
    if (req.actor === "organization") {
      const organizations = await this.adminOrganizations(ctx, tokens);
      const configured = ctx.env.RELAY_LINKEDIN_ORGANIZATION_URN?.trim();
      if (configured && !/^urn:li:organization:\d+$/.test(configured)) {
        throw new RelayError(
          "RELAY_LINKEDIN_ORGANIZATION_URN must be a LinkedIn organization URN such as urn:li:organization:123.",
          "linkedin_page_target_invalid",
          undefined,
          500,
        );
      }
      if (!configured && organizations.length > 1) {
        throw new RelayError(
          "This LinkedIn account administers more than one Page. Set RELAY_LINKEDIN_ORGANIZATION_URN to the organization URN Relay should connect.",
          "linkedin_page_selection_required",
          { organizations },
          409,
        );
      }
      const organization = configured ? organizations.find((urn) => urn === configured) : organizations[0];
      if (!organization) {
        if (configured) {
          throw new RelayError(
            "The configured LinkedIn Page was not found among the Pages this account administers. Confirm the Page admin role and RELAY_LINKEDIN_ORGANIZATION_URN.",
            "linkedin_page_not_admin",
            undefined,
            403,
          );
        }
        throw new RelayError(
          "No LinkedIn company page was found for this account. Confirm that you are a page admin and that the app has Community Management API access.",
          "linkedin_page_none",
          undefined,
          400,
        );
      }
      const orgId = organization.split(":").pop() ?? organization;
      let pageName = `LinkedIn Page ${orgId}`;
      let pageHandle = organization;
      try {
        const orgBody = await providerFetch(
          ctx,
          "LinkedIn page details",
          `${ORGANIZATIONS_URL}/${encodeURIComponent(orgId)}?projection=(localizedName,vanityName)`,
          { headers: linkedinHeaders(tokens.accessToken) },
        );
        const org = asObject(orgBody);
        pageName = getString(org, "localizedName") ?? pageName;
        pageHandle = getString(org, "vanityName") ?? pageHandle;
      } catch {
        // The ACL is enough to publish; page details are display-only.
      }
      profile = {
        externalId: orgId,
        handle: pageHandle,
        displayName: pageName,
      };
      return {
        profile,
        tokens,
        scopes: grantedScopes.length > 0 ? grantedScopes : [...requestedScopes],
        accountMeta: {
          actorType: "organization",
          organizationUrn: organization,
          label: pageName,
        },
      };
    }
    return { profile, tokens, scopes: grantedScopes.length > 0 ? grantedScopes : [...requestedScopes] };
  }

  private async adminOrganizations(ctx: AdapterContext, tokens: OAuthTokens): Promise<string[]> {
    const body = await providerFetch(ctx, "LinkedIn page list", ORGANIZATION_ACLS_URL, {
      headers: linkedinHeaders(tokens.accessToken),
    });
    const elements = Array.isArray(asObject(body)?.elements) ? (asObject(body)?.elements as unknown[]) : [];
    const urns = elements
      .map((entry) => getString(asObject(entry), "organizationalTarget"))
      .filter((value): value is string => Boolean(value));
    return [...new Set(urns)];
  }

  async refresh(ctx: AdapterContext, tokens: OAuthTokens): Promise<OAuthTokens> {
    const { clientId, clientSecret } = ctx.credentials("linkedin");
    if (!clientId || !clientSecret) throw new RelayError("LinkedIn client id and secret are required", "linkedin_credentials_missing");
    if (!tokens.refreshToken) throw new AuthError("LinkedIn refresh token is missing; reconnect the account", { reason: "refresh_token_missing" });
    const body = await providerFetch(ctx, "LinkedIn token refresh", TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody({
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    const refreshed = oauthTokensFrom(body, ctx.now());
    return { ...refreshed, refreshToken: refreshed.refreshToken ?? tokens.refreshToken };
  }

  async publish(ctx: AdapterContext, input: PublishInput): Promise<PublishResult> {
    if (!this.isLive(ctx) || !input.tokens) return mockPublish("linkedin", input);
    const part = input.post.parts[0];
    if (!part) throw new RelayError("LinkedIn requires at least one part", "linkedin_part_missing");
    if (input.post.parts.length !== 1) {
      throw new RelayError("LinkedIn supports one post per draft; split the thread into separate drafts.", "linkedin_thread_unsupported", undefined, 400);
    }
    if (part.media.length > 1) {
      throw new RelayError("LinkedIn supports one image, one video or one PDF document per post.", "linkedin_media_limit", undefined, 400);
    }

    if (input.account.actorType === "organization" && !input.account.scopes?.includes("w_organization_social")) {
      throw new RelayError(
        "LinkedIn Page publishing needs organization permissions. Reconnect the page after LinkedIn approves Community Management API access.",
        "linkedin_page_scope_missing",
        undefined,
        403,
      );
    }
    const author = input.account.actorType === "organization"
      ? organizationUrn(input.account)
      : personUrn(input.account);
    let mediaUrn: string | undefined;
    if (part.media[0]) {
      const blob = await ctx.readMedia(part.media[0]);
      mediaUrn = part.media[0].kind === "video"
        ? await this.uploadVideo(ctx, input.tokens, author, blob)
        : part.media[0].kind === "document"
          ? await this.uploadDocument(ctx, input.tokens, author, blob)
          : await this.uploadImage(ctx, input.tokens, author, blob);
    }

    const payload: Record<string, unknown> = {
      author,
      commentary: part.text,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
      ...(mediaUrn
        ? {
            content: {
              media: {
                id: mediaUrn,
                ...(part.media[0]?.kind === "document" && input.post.options.linkedinDocumentTitle
                  ? { title: input.post.options.linkedinDocumentTitle }
                  : {}),
              },
            },
          }
        : {}),
    };
    const { headers } = await rawRequest(ctx, "LinkedIn create post", POSTS_URL, {
      method: "POST",
      headers: linkedinHeaders(input.tokens.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
    });
    const postId = headers.get("x-restli-id") ?? "";
    if (!postId) throw new RelayError("LinkedIn accepted the post without returning x-restli-id", "linkedin_post_id_missing", undefined, 502);
    return {
      platformPostId: postId,
      url: postUrl(postId),
      mock: false,
      details: { author, mediaUrn },
    };
  }

  private async uploadDocument(ctx: AdapterContext, tokens: OAuthTokens, owner: string, blob: MediaBlob): Promise<string> {
    const initialize = await rawRequest(ctx, "LinkedIn document initialize", `${DOCUMENTS_URL}?action=initializeUpload`, {
      method: "POST",
      headers: linkedinHeaders(tokens.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({ initializeUploadRequest: { owner } }),
    });
    const value = asObject(asObject(initialize.body)?.value) ?? {};
    const uploadUrl = getString(value, "uploadUrl");
    const document = getString(value, "document");
    if (!uploadUrl || !document) {
      throw new RelayError("LinkedIn document initialize response was incomplete", "linkedin_document_upload_failed", undefined, 502);
    }
    const upload = await ctx.fetch(uploadUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": blob.mimeType,
      },
      body: new Uint8Array(blob.buffer),
    });
    if (!upload.ok) {
      throw new RelayError(`LinkedIn document upload failed with HTTP ${upload.status}`, "linkedin_document_upload_failed", undefined, 502);
    }
    for (let attempt = 0; attempt < VIDEO_POLL_LIMIT; attempt += 1) {
      const { body } = await rawRequest(ctx, "LinkedIn document status", `${DOCUMENTS_URL}/${encodeURIComponent(document)}`, {
        headers: linkedinHeaders(tokens.accessToken),
      });
      const status = (getString(asObject(body), "status") ?? "").toUpperCase();
      if (status === "AVAILABLE" || status === "READY") return document;
      if (status === "PROCESSING_FAILED" || status === "FAILED") {
        throw new RelayError("LinkedIn document processing failed", "linkedin_document_processing_failed", body, 502);
      }
      await sleep(VIDEO_POLL_INTERVAL_MS);
    }
    throw new RelayError("LinkedIn document processing timed out", "linkedin_document_processing_timeout", undefined, 504);
  }

  private async uploadImage(ctx: AdapterContext, tokens: OAuthTokens, owner: string, blob: MediaBlob): Promise<string> {
    const { body } = await rawRequest(ctx, "LinkedIn image initialize", `${IMAGES_URL}?action=initializeUpload`, {
      method: "POST",
      headers: linkedinHeaders(tokens.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({ initializeUploadRequest: { owner } }),
    });
    const value = asObject(asObject(body)?.value) ?? {};
    const uploadUrl = getString(value, "uploadUrl");
    const image = getString(value, "image");
    if (!uploadUrl || !image) throw new RelayError("LinkedIn image initialize response was incomplete", "linkedin_image_upload_failed", undefined, 502);
    const upload = await ctx.fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": blob.mimeType },
      body: new Uint8Array(blob.buffer),
    });
    if (!upload.ok) throw new RelayError(`LinkedIn image upload failed with HTTP ${upload.status}`, "linkedin_image_upload_failed", undefined, 502);
    return image;
  }

  private async uploadVideo(ctx: AdapterContext, tokens: OAuthTokens, owner: string, blob: MediaBlob): Promise<string> {
    const initialize = await rawRequest(ctx, "LinkedIn video initialize", `${VIDEOS_URL}?action=initializeUpload`, {
      method: "POST",
      headers: linkedinHeaders(tokens.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        initializeUploadRequest: {
          owner,
          fileSize: blob.buffer.length,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      }),
    });
    const value = asObject(asObject(initialize.body)?.value) ?? {};
    const video = getString(value, "video");
    const uploadToken = getString(value, "uploadToken") ?? "";
    const instructions = Array.isArray(value.uploadInstructions) ? value.uploadInstructions : [];
    if (!video || instructions.length === 0) {
      throw new RelayError("LinkedIn video initialize response was incomplete", "linkedin_video_upload_failed", undefined, 502);
    }
    const uploadedPartIds: string[] = [];
    for (const raw of instructions) {
      const instruction = asObject(raw) ?? {};
      const url = getString(instruction, "uploadUrl");
      const first = Number(instruction.firstByte ?? 0);
      const last = Number(instruction.lastByte ?? -1);
      if (!url || !Number.isFinite(first) || !Number.isFinite(last) || last < first) {
        throw new RelayError("LinkedIn video upload instruction was invalid", "linkedin_video_upload_failed", undefined, 502);
      }
      const chunk = blob.buffer.subarray(first, last + 1);
      const upload = await ctx.fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes ${first}-${last}/${blob.buffer.length}`,
        },
        body: new Uint8Array(chunk),
      });
      if (!upload.ok) throw new RelayError(`LinkedIn video chunk failed with HTTP ${upload.status}`, "linkedin_video_upload_failed", undefined, 502);
      const partId = upload.headers.get("x-amz-upload-part-id") ?? upload.headers.get("etag") ?? "";
      if (partId) uploadedPartIds.push(partId);
    }
    await rawRequest(ctx, "LinkedIn video finalize", `${VIDEOS_URL}?action=finalizeUpload`, {
      method: "POST",
      headers: linkedinHeaders(tokens.accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({ finalizeUploadRequest: { video, uploadToken, uploadedPartIds } }),
    });
    for (let attempt = 0; attempt < VIDEO_POLL_LIMIT; attempt += 1) {
      const { body } = await rawRequest(ctx, "LinkedIn video status", `${VIDEOS_URL}/${encodeURIComponent(video)}`, {
        headers: linkedinHeaders(tokens.accessToken),
      });
      const status = (getString(asObject(body), "status") ?? "").toUpperCase();
      if (status === "AVAILABLE" || status === "READY") return video;
      if (status === "FAILED" || status === "ERROR") {
        throw new RelayError("LinkedIn video processing failed", "linkedin_video_processing_failed", body, 502);
      }
      await sleep(VIDEO_POLL_INTERVAL_MS);
    }
    throw new RelayError("LinkedIn video processing timed out", "linkedin_video_processing_timeout", undefined, 504);
  }
}
