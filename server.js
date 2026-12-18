import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createClient } from "@supabase/supabase-js";

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "200kb" }));
app.use(express.static("public"));

const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DASHBOARD_TOKEN"];
for (const key of required) {
  if (!process.env[key]) console.warn(`Missing environment variable: ${key}`);
}
const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  : null;

const employees = [
  { name: "Script Writer", role: "Creates video ideas, outlines and scripts." },
  { name: "Video Editor", role: "Creates editing plans, shot lists and pacing notes. Does not render video files." },
  { name: "Thumbnail Artist", role: "Creates thumbnail concepts and image-generation prompts." },
  { name: "SEO Manager", role: "Drafts searchable titles, descriptions and tags." },
  { name: "Channel Analyst", role: "Analyzes metrics supplied by the user and suggests experiments." }
];

app.get("/api/health", (_req, res) => res.json({
  ok: true, service: "CreatorBot HQ", worker: workerStarted ? "running" : "starting"
}));

const limiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: true, legacyHeaders: false });
app.use("/api", limiter);
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  const expected = process.env.DASHBOARD_TOKEN;
  const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!expected || supplied !== expected) return res.status(401).json({ error: "Invalid dashboard token." });
  if (!supabase) return res.status(503).json({ error: "Database is not configured. Check Supabase environment variables." });
  next();
});

app.get("/api/employees", (_req, res) => res.json({ employees }));
app.get("/api/tasks", async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 30, 100);
    const { data, error } = await supabase.from("creatorbot_tasks")
      .select("id,title,employee,status,output,error,created_at,updated_at")
      .order("created_at", { ascending: false }).limit(limit);
    if (error) throw error;
    res.json({ tasks: data, worker: workerStarted ? "running" : "starting" });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/tasks", async (req, res) => {
  try {
    const title = String(req.body.title || "").trim().slice(0, 2000);
    let employee = String(req.body.employee || "auto");
    if (!title) return res.status(400).json({ error: "Task description is required." });
    if (employee === "auto" || !employees.some(e => e.name === employee)) employee = chooseEmployee(title);
    const { data, error } = await supabase.from("creatorbot_tasks")
      .insert({ title, employee, status: "queued" }).select().single();
    if (error) throw error;
    res.status(201).json({ task: data });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

function chooseEmployee(title) {
  const t = title.toLowerCase();
  if (/thumbnail|image|cover|visual|poster/.test(t)) return "Thumbnail Artist";
  if (/edit|cut|video|shot|clip/.test(t)) return "Video Editor";
  if (/title|tag|seo|description|keyword/.test(t)) return "SEO Manager";
  if (/analytics|views|retention|metrics|performance/.test(t)) return "Channel Analyst";
  return "Script Writer";
}

async function generateWork(task) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured. Add it in your Render environment variables.");
  const role = employees.find(e => e.name === task.employee)?.role || "Helpful YouTube creator assistant.";
  const prompt = `You are the ${task.employee} in a YouTube creator team. ${role}
Create a useful, practical deliverable for this request:
${task.title}
Be clear and organized. Do not claim to have edited, uploaded, published, or accessed a channel unless an integration actually did so. If information is missing, state assumptions.`;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      messages: [
        { role: "system", content: "You are a careful, creative YouTube production assistant." },
        { role: "user", content: prompt }
      ],
      temperature: 0.7
    })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || `AI service returned ${response.status}`);
  return result.choices?.[0]?.message?.content || "No output was returned.";
}

let workerStarted = false;
async function workerLoop() {
  workerStarted = true;
  console.log("CreatorBot worker started.");
  while (true) {
    try {
      if (supabase && process.env.OPENAI_API_KEY) {
        const { data: queued, error } = await supabase.from("creatorbot_tasks")
          .select("*").eq("status", "queued").order("created_at", { ascending: true }).limit(1);
        if (error) throw error;
        if (queued?.length) {
          const task = queued[0];
          const { data: claimed, error: claimError } = await supabase.from("creatorbot_tasks")
            .update({ status: "working", error: null }).eq("id", task.id).eq("status", "queued")
            .select().maybeSingle();
          if (claimError) throw claimError;
          if (claimed) {
            try {
              const output = await generateWork(claimed);
              const { error: saveError } = await supabase.from("creatorbot_tasks")
                .update({ status: "completed", output, updated_at: new Date().toISOString() }).eq("id", task.id);
              if (saveError) throw saveError;
            } catch (e) {
              await supabase.from("creatorbot_tasks").update({
                status: "failed", error: String(e.message).slice(0, 1000), updated_at: new Date().toISOString()
              }).eq("id", task.id);
              console.error("Task failed:", e.message);
            }
          }
        }
      }
    } catch (e) { console.error("Worker loop error:", e.message); }
    await new Promise(resolve => setTimeout(resolve, Number(process.env.WORKER_POLL_MS) || 12000));
  }
}

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`CreatorBot HQ listening on ${port}`);
  workerLoop();
});
