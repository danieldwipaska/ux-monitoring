import { NextRequest } from "next/server";
import { subDays, subMonths } from "date-fns";
import connectDB from "@/lib/mongodb";
import Log from "@/models/Log";
import {
  authenticateUser,
  authenticateAppToken,
  requireSuperUser,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/middleware";
import { logRateLimiter } from "@/lib/rate-limiter";

const VALID_LEVELS = new Set(["info", "warn", "error", "debug"]);
const MAX_LIMIT = 200;
const MAX_SEARCH_LENGTH = 200;
const MAX_METADATA_BYTES = 65536;
const MAX_METADATA_DEPTH = 10;
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (depth > MAX_METADATA_DEPTH) {
    return "[Max depth exceeded]";
  }
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (BLOCKED_KEYS.has(k) || k.startsWith("$")) {
        continue;
      }
      clean[k] = sanitizeMetadata(v, depth + 1);
    }
    return clean;
  }
  return undefined;
}

// GET logs (for dashboard - requires user authentication)
export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateUser(request);

    if (!auth) {
      return createErrorResponse("Unauthorized", 401);
    }

    const { searchParams } = new URL(request.url);
    const parsedPage = parseInt(searchParams.get("page") || "1", 10);
    const parsedLimit = parseInt(searchParams.get("limit") || "50", 10);
    const page = Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 50));

    const level = searchParams.get("level");
    const source = searchParams.get("source");
    const search = searchParams.get("search");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const query: any = {
      timestamp: {},
    };

    if (startDate) {
      const parsedStart = new Date(startDate);
      if (isNaN(parsedStart.getTime())) {
        return createErrorResponse("Invalid startDate", 400);
      }
      query.timestamp.$gte = parsedStart;
    }
    if (endDate) {
      const parsedEnd = new Date(endDate);
      if (isNaN(parsedEnd.getTime())) {
        return createErrorResponse("Invalid endDate", 400);
      }
      query.timestamp.$lte = parsedEnd;
    }
    if (Object.keys(query.timestamp).length === 0) {
      delete query.timestamp;
    }

    if (level) {
      if (!VALID_LEVELS.has(level)) {
        return createErrorResponse("Invalid log level", 400);
      }
      query.level = level;
    }

    if (source) {
      query.source = source.slice(0, 128);
    }

    if (search && search.trim()) {
      const safeSearch = escapeRegex(search.trim().slice(0, MAX_SEARCH_LENGTH));
      query.$or = [
        { "metadata.message": { $regex: safeSearch, $options: "i" } },
        { event: { $regex: safeSearch, $options: "i" } },
        { source: { $regex: safeSearch, $options: "i" } },
      ];
    }

    await connectDB();

    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      Log.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("apiKeyId", "name")
        .lean(),
      Log.countDocuments(query),
    ]);

    return createSuccessResponse({
      logs,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get logs error:", error);
    return createErrorResponse("Internal server error", 500);
  }
}

// DELETE logs older than specified period (super_user only)
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse("Invalid request body", 400);
    }

    const { period } = body ?? {};

    if (!["2weeks", "1month", "3months"].includes(period)) {
      return createErrorResponse("Invalid period specified", 400);
    }

    await connectDB();

    let cutoffDate: Date;
    const now = new Date();

    switch (period) {
      case "2weeks":
        cutoffDate = subDays(now, 14);
        break;
      case "1month":
        cutoffDate = subMonths(now, 1);
        break;
      case "3months":
        cutoffDate = subMonths(now, 3);
        break;
      default:
        return createErrorResponse("Invalid period", 400);
    }

    const result = await Log.deleteMany({
      timestamp: { $lt: cutoffDate },
    });

    return createSuccessResponse({
      message: `Successfully deleted ${result.deletedCount} logs`,
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Error deleting logs:", error);
    return createErrorResponse("Failed to delete logs", 500);
  }
}

// POST create a new log (requires valid App JWT token)
export async function POST(request: NextRequest) {
  try {
    const appAuth = await authenticateAppToken(request);
    if (!appAuth) {
      return createErrorResponse("Unauthorized or invalid app token", 401);
    }

    const rateLimitResult = logRateLimiter(`logs:key:${appAuth.apiKeyId}`);
    if (!rateLimitResult.allowed) {
      return createErrorResponse("Rate limit exceeded for this API key", 429);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse("Invalid request body", 400);
    }

    const { level, event, source, metadata, timestamp } = body ?? {};

    if (typeof level !== "string" || typeof event !== "string" || typeof source !== "string") {
      return createErrorResponse("Level, event, and source must be strings", 400);
    }

    const trimmedEvent = event.trim();
    const trimmedSource = source.trim();

    if (!trimmedEvent || !trimmedSource) {
      return createErrorResponse("Level, event, and source are required", 400);
    }

    if (trimmedEvent.length > 256 || trimmedSource.length > 128) {
      return createErrorResponse("Event or source exceeds maximum allowed length", 400);
    }

    if (!VALID_LEVELS.has(level)) {
      return createErrorResponse("Invalid log level", 400);
    }

    let parsedTimestamp = new Date();
    if (timestamp !== undefined && timestamp !== null) {
      if (typeof timestamp !== "string" && typeof timestamp !== "number") {
        return createErrorResponse("Invalid timestamp", 400);
      }
      parsedTimestamp = new Date(timestamp);
      if (isNaN(parsedTimestamp.getTime())) {
        return createErrorResponse("Invalid timestamp", 400);
      }
    }

    let sanitizedMetadata: Record<string, unknown> | undefined;
    if (metadata !== undefined && metadata !== null) {
      if (typeof metadata !== "object" || Array.isArray(metadata)) {
        return createErrorResponse("Metadata must be a JSON object", 400);
      }
      const serializedSize = Buffer.byteLength(JSON.stringify(metadata), "utf8");
      if (serializedSize > MAX_METADATA_BYTES) {
        return createErrorResponse("Metadata payload exceeds 64KB limit", 413);
      }
      sanitizedMetadata = sanitizeMetadata(metadata) as Record<string, unknown>;
    }

    await connectDB();

    const forwardedFor = request.headers.get("x-forwarded-for");
    const ip = (forwardedFor ? forwardedFor.split(",")[0]?.trim() : request.headers.get("x-real-ip")?.trim())?.slice(0, 64);
    const userAgent = request.headers.get("user-agent")?.slice(0, 512);

    const logData = {
      level,
      event: trimmedEvent,
      source: trimmedSource,
      metadata: sanitizedMetadata,
      apiKeyId: appAuth.apiKeyId,
      ownerId: appAuth.ownerId,
      ip: ip || undefined,
      userAgent: userAgent || undefined,
      timestamp: parsedTimestamp,
    };

    const logs = await Log.create([logData]);
    const log = logs[0];

    return createSuccessResponse(
      {
        message: "Log created successfully",
        logId: log._id,
      },
      201
    );
  } catch (error) {
    console.error("Create log error:", error);
    return createErrorResponse("Internal server error", 500);
  }
}
