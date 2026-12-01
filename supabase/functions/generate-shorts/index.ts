import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const BodySchema = z.object({
  analysisId: z.string().uuid(),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/),
  clipLength: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  platform: z.enum(["youtube", "instagram"]).default("youtube"),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return json({ success: false, error: "Invalid request", details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { analysisId, videoId, clipLength, platform } = parsed.data;
    console.log("Generating shorts for analysis:", analysisId);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: analysis, error: fetchError } = await supabase
      .from("video_analyses")
      .select("*")
      .eq("id", analysisId)
      .single();

    if (fetchError || !analysis) return json({ success: false, error: "Analysis not found" }, 404);

    const viralMoments = (analysis.viral_moments ?? []) as Array<{
      timestamp: string;
      description: string;
      startSeconds: number;
    }>;
    if (viralMoments.length === 0) {
      return json({ success: false, error: "No viral moments found in this video" }, 400);
    }

    const duration = Number(analysis.video_duration) || 0;
    const shorts = [];

    for (let i = 0; i < Math.min(3, viralMoments.length); i++) {
      const moment = viralMoments[i];
      const shortNumber = i + 1;
      const startTime = Math.max(0, Math.floor(moment.startSeconds || 0));
      const endTime = duration > 0 ? Math.min(startTime + clipLength, duration) : startTime + clipLength;
      const label = platform === "instagram" ? "Reel" : "Short";
      const title = `${analysis.video_title ?? "Video"} - ${label} ${shortNumber} (${clipLength}s)`;

      const { data: row, error: insertError } = await supabase
        .from("generated_shorts")
        .insert({
          analysis_id: analysisId,
          short_number: shortNumber,
          start_time: startTime,
          end_time: endTime,
          title,
          description: moment.description,
        })
        .select()
        .single();

      if (insertError) console.error("Error saving short:", insertError);

      shorts.push({
        id: row?.id ?? `${analysisId}-${shortNumber}`,
        shortNumber,
        title,
        description: moment.description,
        startTime,
        endTime,
        timestamp: moment.timestamp,
        previewUrl: `https://www.youtube.com/embed/${videoId}?start=${startTime}&end=${endTime}&rel=0`,
        watchUrl: `https://youtu.be/${videoId}?t=${startTime}`,
        downloadUrl: null,
        platform,
        clipLength: endTime - startTime,
      });
    }

    console.log("Generated shorts:", shorts.length);
    return json({ success: true, shorts });
  } catch (error) {
    console.error("Error in generate-shorts function:", error);
    return json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, 500);
  }
});
