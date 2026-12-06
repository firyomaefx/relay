// Traceability: REQ-016
import { RelayError } from "@relay/core";
import type {
  AdapterContext,
  AuthorizeRequest,
  AuthorizeResult,
  ConnectResult,
  ExchangeRequest,
  PlatformAdapter,
  PlatformLimits,
  PublishInput,
  PublishResult,
  TokenConnectRequest,
} from "@relay/core";
import { asObject, getNumber, getString } from "./http.js";
import { mockPublish } from "../mock.js";

const DEFAULT_API_BASE = "https://api.telegram.org";
const GET_ME = "getMe";
const GET_CHAT = "getChat";
const GET_CHAT_MEMBER = "getChatMember";
const SEND_MESSAGE = "sendMessage";
const SEND_PHOTO = "sendPhoto";
const SEND_VIDEO = "sendVideo";

interface TelegramBot {
  id: number;
  username?: string;
  first_name?: string;
}

interface TelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

interface TelegramMember {
  status?: string;
  can_post_messages?: boolean;
}

function apiBase(ctx: AdapterContext): string {
  return (ctx.env.TELEGRAM_API_BASE?.trim() || DEFAULT_API_BASE).replace(/\/+$/, "");
}

function tokenFrom(input: PublishInput): string {
  const token = input.tokens?.accessToken?.trim();
  if (!token) {
    throw new RelayError(
      "Telegram bot token is missing. Reconnect the channel.",
      "telegram_token_missing",
      undefined,
      401,
    );
  }
  return token;
}

function chatIdFrom(input: PublishInput): string {
  const chatId = input.account.externalId?.trim();
  if (!chatId) {
    throw new RelayError(
      "Telegram channel id is missing. Reconnect the channel.",
      "telegram_channel_missing",
      undefined,
      400,
    );
  }
  return chatId;
}

/**
 * Trim and normalize the customer's channel input into a Bot API chat target.
 *
 * Public channels use @username. Private channels need their numeric -100...
 * id; invite links cannot be resolved by a bot that is not already a member.
 */
function normalizeChannel(raw: string): string {
  const value = raw.trim();
  if (!value) {
    throw new RelayError("Channel is required", "telegram_channel_required", undefined, 400);
  }
  if (/^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new RelayError("Enter a Telegram channel @username or numeric id.", "telegram_channel_invalid", undefined, 400);
    }
    if (!/(^|\.)t(elegram)?\.me$/i.test(url.hostname)) {
      throw new RelayError("Enter a Telegram channel @username or numeric id.", "telegram_channel_invalid", undefined, 400);
    }
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    if (!path || path.startsWith("+") || /^joinchat\//i.test(path)) {
      throw new RelayError(
        "Invite links cannot be resolved by the Bot API. Add the bot to the channel, then use the channel @username or numeric -100… id.",
        "telegram_channel_invite_unsupported",
        undefined,
        400,
      );
    }
    return normalizeChannel(`@${path}`);
  }
  if (value.startsWith("+") || /^joinchat\//i.test(value)) {
    throw new RelayError(
      "Invite links cannot be resolved by the Bot API. Add the bot to the channel, then use the channel @username or numeric -100… id.",
      "telegram_channel_invite_unsupported",
      undefined,
      400,
    );
  }
  const stripped = value.replace(/^@/, "");
  if (/^-?\d+$/.test(stripped)) return stripped;
  if (/^[A-Za-z][A-Za-z0-9_]{2,}$/.test(stripped)) return `@${stripped}`;
  throw new RelayError("Enter a Telegram channel @username or numeric id.", "telegram_channel_invalid", undefined, 400);
}

function telegramErrorCode(status: number, description: string): string {
  const lower = description.toLowerCase();
  if (status === 401 || lower.includes("unauthorized")) return "telegram_token_invalid";
  if (status === 429) return "telegram_rate_limited";
  if (lower.includes("chat not found") || lower.includes("peer_id_invalid")) return "telegram_chat_not_found";
  if (lower.includes("not enough rights") || lower.includes("chat_admin_required")) return "telegram_bot_not_admin";
  if (lower.includes("not a member") || lower.includes("user not found")) return "telegram_bot_not_member";
  return "telegram_provider_error";
}

async function telegramCall(
  ctx: AdapterContext,
  token: string,
  method: string,
  payload?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const url = `${apiBase(ctx)}/bot${token}/${method}`;
  let response: Response;
  try {
    response = await ctx.fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    // Never include the request URL: it contains the bot token.
    throw new RelayError("Telegram could not be reached. Try again.", "telegram_unreachable", undefined, 502);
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
    body = undefined;
  }
  const object = asObject(body);
  if (!object || object.ok !== true) {
    const description = getString(object, "description") ?? `Telegram returned HTTP ${response.status}.`;
    const code = telegramErrorCode(response.status, description);
    throw new RelayError(
      `Telegram: ${description}`,
      code,
      { providerStatus: response.status },
      response.status >= 400 && response.status < 500 ? response.status : 502,
    );
  }
  return asObject(object.result) ?? {};
}

async function telegramMultipart(
  ctx: AdapterContext,
  token: string,
  method: string,
  fields: Record<string, string>,
  file: { field: string; blob: { buffer: Buffer; mimeType: string; filename: string } },
): Promise<Record<string, unknown>> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value) form.append(key, value);
  }
  form.append(file.field, new Blob([new Uint8Array(file.blob.buffer)], { type: file.blob.mimeType }), file.blob.filename);
  let response: Response;
  try {
    response = await ctx.fetch(`${apiBase(ctx)}/bot${token}/${method}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new RelayError("Telegram could not be reached. Try again.", "telegram_unreachable", undefined, 502);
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
    body = undefined;
  }
  const object = asObject(body);
  if (!object || object.ok !== true) {
    const description = getString(object, "description") ?? `Telegram returned HTTP ${response.status}.`;
    const code = telegramErrorCode(response.status, description);
    throw new RelayError(
      `Telegram: ${description}`,
      code,
      { providerStatus: response.status },
      response.status >= 400 && response.status < 500 ? response.status : 502,
    );
  }
  return asObject(object.result) ?? {};
}

function publicPostUrl(chat: TelegramChat | undefined, messageId: string): string | undefined {
  const username = chat?.username?.trim();
  return username ? `https://t.me/${username}/${messageId}` : undefined;
}

export class TelegramAdapter implements PlatformAdapter {
  readonly platform = "telegram" as const;

  readonly limits: PlatformLimits = {
    platform: "telegram",
    displayName: "Telegram",
    maxTextLength: 4096,
    captionMaxLength: 1024,
    maxParts: 1,
    maxMediaPerPost: 1,
    maxVideosPerPost: 1,
    maxMediaWithVideo: 1,
    requiresMedia: false,
    maxImageBytes: 10 * 1024 * 1024,
    maxVideoBytes: 50 * 1024 * 1024,
    allowedImageTypes: ["image/jpeg", "image/png", "image/webp"],
    allowedVideoTypes: ["video/mp4", "video/quicktime", "video/webm"],
    mediaUpload: "direct",
    notes: "One text or one photo/video per channel post. The bot must be a channel administrator with Post messages.",
  };

  /**
   * Telegram has no app-level credentials. The customer supplies a bot token at
   * connect time, so the platform is available whenever Relay is not in mock mode.
   */
  isConfigured(_ctx: AdapterContext): boolean {
    return true;
  }

  isLive(ctx: AdapterContext): boolean {
    return !ctx.forceMock;
  }

  async authorize(_ctx: AdapterContext, _req: AuthorizeRequest): Promise<AuthorizeResult> {
    throw new RelayError(
      "Telegram uses a bot token, not OAuth. Connect with a bot token and channel.",
      "telegram_token_required",
      undefined,
      400,
    );
  }

  async exchange(_ctx: AdapterContext, _req: ExchangeRequest): Promise<ConnectResult> {
    throw new RelayError(
      "Telegram uses a bot token, not OAuth. Connect with a bot token and channel.",
      "telegram_token_required",
      undefined,
      400,
    );
  }

  async connectWithToken(ctx: AdapterContext, req: TokenConnectRequest): Promise<ConnectResult> {
    const token = req.token.trim();
    if (!token) throw new RelayError("Bot token is required", "telegram_token_required", undefined, 400);
    const target = normalizeChannel(req.channel);

    const bot = (await telegramCall(ctx, token, GET_ME)) as unknown as TelegramBot;
    if (!bot.id) {
      throw new RelayError(
        "Telegram did not return a bot identity. Check the token from BotFather.",
        "telegram_token_invalid",
        undefined,
        401,
      );
    }

    let chat: TelegramChat;
    try {
      chat = (await telegramCall(ctx, token, GET_CHAT, { chat_id: target })) as unknown as TelegramChat;
    } catch (error) {
      if (error instanceof RelayError && error.code === "telegram_chat_not_found") {
        throw new RelayError(
          `Channel ${target} was not found. Check the @username or numeric id, then add the bot to the channel.`,
          "telegram_chat_not_found",
          undefined,
          400,
        );
      }
      throw error;
    }

    if (chat.type !== "channel") {
      throw new RelayError(
        "That chat is not a channel. Relay currently publishes only to Telegram channels.",
        "telegram_not_a_channel",
        undefined,
        400,
      );
    }

    let member: TelegramMember;
    try {
      member = (await telegramCall(ctx, token, GET_CHAT_MEMBER, {
        chat_id: chat.id,
        user_id: bot.id,
      })) as unknown as TelegramMember;
    } catch (error) {
      if (
        error instanceof RelayError &&
        (error.code === "telegram_bot_not_member" ||
          error.code === "telegram_chat_not_found" ||
          error.code === "telegram_bot_not_admin")
      ) {
        throw new RelayError(
          `The bot could not verify its role in ${chat.title || target}. Add it as a channel administrator with Post messages, then try again.`,
          "telegram_bot_not_admin",
          undefined,
          403,
        );
      }
      throw error;
    }

    const status = String(member.status ?? "");
    if (status !== "administrator" && status !== "creator") {
      throw new RelayError(
        `The bot is not an administrator of ${chat.title || target}. Add it as a channel administrator with Post messages, then try again.`,
        "telegram_bot_not_admin",
        undefined,
        403,
      );
    }
    if (status === "administrator" && member.can_post_messages !== true) {
      throw new RelayError(
        `The bot is an administrator of ${chat.title || target} but cannot post messages. Enable "Post messages" for the bot.`,
        "telegram_bot_cannot_post",
        undefined,
        403,
      );
    }

    const handle = chat.username?.trim() || chat.title?.trim() || String(chat.id);
    return {
      profile: {
        externalId: String(chat.id),
        handle,
        displayName: chat.title?.trim() || handle,
      },
      tokens: { accessToken: token, tokenType: "bot" },
      scopes: ["telegram_bot"],
    };
  }

  async publish(ctx: AdapterContext, input: PublishInput): Promise<PublishResult> {
    if (!this.isLive(ctx)) return mockPublish("telegram", input);
    const token = tokenFrom(input);
    const chatId = chatIdFrom(input);
    const part = input.post.parts[0];
    if (!part) {
      throw new RelayError("Telegram needs one text or media part", "telegram_part_missing", undefined, 400);
    }
    const caption = part.text.trim();
    if (part.media.length === 0) {
      if (!caption) {
        throw new RelayError("Telegram needs text or one image/video", "telegram_content_missing", undefined, 400);
      }
      const result = await telegramCall(ctx, token, SEND_MESSAGE, { chat_id: chatId, text: caption });
      const messageId = String(getNumber(result, "message_id") ?? "");
      const chat = asObject(result.chat) as unknown as TelegramChat | undefined;
      return {
        platformPostId: messageId,
        ...(publicPostUrl(chat, messageId) ? { url: publicPostUrl(chat, messageId) } : {}),
        mock: false,
        details: { chatId, messageId },
      };
    }

    if (part.media.length > 1) {
      throw new RelayError("Telegram accepts one image or one video per post", "telegram_media_limit", undefined, 400);
    }
    const media = part.media[0]!;
    if (caption.length > 1024) {
      throw new RelayError(
        `Telegram captions allow at most 1024 characters; this one has ${caption.length}.`,
        "telegram_caption_too_long",
        undefined,
        400,
      );
    }
    const method = media.kind === "video" ? SEND_VIDEO : SEND_PHOTO;
    const field = media.kind === "video" ? "video" : "photo";
    let result: Record<string, unknown>;
    if (media.url && !media.path) {
      result = await telegramCall(ctx, token, method, {
        chat_id: chatId,
        ...(caption ? { caption } : {}),
        [field]: media.url,
        ...(media.kind === "video" ? { supports_streaming: true } : {}),
      });
    } else {
      const blob = await ctx.readMedia(media);
      result = await telegramMultipart(
        ctx,
        token,
        method,
        {
          chat_id: chatId,
          ...(caption ? { caption } : {}),
          ...(media.kind === "video" ? { supports_streaming: "true" } : {}),
        },
        { field, blob },
      );
    }
    const messageId = String(getNumber(result, "message_id") ?? "");
    const chat = asObject(result.chat) as unknown as TelegramChat | undefined;
    return {
      platformPostId: messageId,
      ...(publicPostUrl(chat, messageId) ? { url: publicPostUrl(chat, messageId) } : {}),
      mock: false,
      details: { chatId, messageId, mediaKind: media.kind },
    };
  }
}
