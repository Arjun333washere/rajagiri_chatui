import { NextResponse } from "next/server";
import { CosmosClient } from "@azure/cosmos";

const endpoint = process.env.COSMOS_ENDPOINT!;
const key = process.env.COSMOS_KEY!;

const databaseId = "rajagiri";
const containerId = "user_data";

const client = new CosmosClient({ endpoint, key });

export async function POST(request: Request) {
  try {
    const { id, partitionKey, message } = await request.json();

    if (!id || !partitionKey || !message) {
      console.error("Missing required fields:", { id, partitionKey, message });
      return NextResponse.json(
        { error: "id, partitionKey, and message are required" },
        { status: 400 }
      );
    }

    const database = client.database(databaseId);
    const container = database.container(containerId);

    // 1. Try to read existing doc
    let { resource } = await container.item(id, partitionKey).read();

    // 2. If not found → create new doc
    if (!resource) {
      const newItem = {
        id,
        partitionKey,
        history: [],
      };

      const { resource: createdResource } = await container.items.create(newItem);
      resource = createdResource;
      console.log("Created new item in Cosmos DB:", resource);
    }

    // Ensure history array exists
    resource.history = resource.history || [];

    // 3. Append user message
    resource.history.push({ role: "human", content: message });

    // 4. Call backend (ensure correct endpoint - use /chat)
    console.log("Calling backend /chat with history length:", resource.history.length);
    const backendRes = await fetch("http://127.0.0.1:8000/chat", {//http://localhost:7000
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        history: resource.history,
        model: "gpt-4o-mini",
        temperature: 0.7,
      }),
    });

    if (!backendRes.ok) {
      const text = await backendRes.text();
      console.error("Backend returned error:", backendRes.status, text);
      throw new Error(`Backend error: ${backendRes.status} ${text}`);
    }

    const backendData = await backendRes.json();
    console.log("Backend response:", backendData);

    const aiReply = backendData.response || backendData.reply || "AI did not return a response.";
    // 5. Append AI reply
    resource.history.push({ role: "ai", content: aiReply });
    console.log("Appended AI reply:", aiReply);

    // 6. Upsert (create if not exists, replace if exists)
    const { resource: updated } = await container.items.upsert(resource);
    console.log("Upserted item, history length:", updated?.history?.length);

    // 7. Return updated history + reply (provide both keys for compatibility)
    return NextResponse.json({
      reply: aiReply,
      aiReply: aiReply,
      history: updated?.history,
      model: backendData.model,
      timestamp: backendData.timestamp,
      tool_calls: backendData.tool_calls,
    });
  } catch (err: any) {
    console.error("API /chat error:", err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
