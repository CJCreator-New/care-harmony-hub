import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { getCorsHeaders } from "../_shared/cors.ts";
import { withRateLimit } from "../_shared/rateLimit.ts";
import { getAuthorizedActor } from "../_shared/authorize.ts";
import { logEdge } from "../_shared/sanitizeLog.ts";
import { checkLowStock } from "./service.ts";

/** Today in India, where the hospital's expiry dates are read. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const { actor, response: authError } = await getAuthorizedActor(req, ["admin", "pharmacist"]);
  if (authError) return authError;

  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const result = await checkLowStock({
      hospitalId: actor!.hospitalId,
      today: today(),
      db: supabase,
      readMedications: (from, to) =>
        supabase
          .from("medications")
          .select("id, name, strength, form, current_stock, minimum_stock, expiry_date")
          .eq('hospital_id', actor!.hospitalId)
          .eq("is_active", true)
          .order("id")
          .range(from, to),
    });
    return reply(200, { success: true, ...result });
  } catch (error: unknown) {
    logEdge("error", "check-low-stock", { stage: "check_stock", error });
    return reply(500, { success: false, error: "Internal server error" });
  }
};

serve((req) => withRateLimit(req, handler));
