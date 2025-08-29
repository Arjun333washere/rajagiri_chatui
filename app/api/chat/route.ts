import { NextRequest, NextResponse } from "next/server";
import { CosmosClient } from "@azure/cosmos";

const endpoint = process.env.COSMOS_ENDPOINT!;
const key = process.env.COSMOS_KEY!;

const databaseId = "rajagiri";
const containerId = "user_data";

const client = new CosmosClient({ endpoint, key });

// export async function POST(req: NextRequest) {
//   // Check if the request is for streaming
//   const searchParams = req.nextUrl.searchParams;
//   const isStreaming = searchParams.get("stream") === "true";

//   if (isStreaming) {
//     const body = await req.json();

//     // Create a TransformStream to handle the streaming response
//     const encoder = new TextEncoder();
//     const stream = new TransformStream();
//     const writer = stream.writable.getWriter();

//     try {
//       const response = await fetch("http://127.0.0.1:8000/chat/stream", {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//         },
//         body: JSON.stringify(body),
//       });

//       if (!response.ok) {
//         throw new Error(`HTTP error! status: ${response.status}`);
//       }

//       // Get the reader from the response
//       const reader = response.body?.getReader();

//       if (!reader) {
//         throw new Error("No response body reader available");
//       }

//       // Read the stream
//       while (true) {
//         const { done, value } = await reader.read();

//         if (done) {
//           await writer.close();
//           break;
//         }

//         // Forward the chunks to the client
//         await writer.write(value);
//       }
//     } catch (error) {
//       console.error("Streaming error:", error);
//       const errorMessage = {
//         content: `Error: ${error.message}`,
//         done: true,
//       };
//       await writer.write(encoder.encode(JSON.stringify(errorMessage)));
//       await writer.close();
//     }

//     // Return the stream
//     return new Response(stream.readable, {
//       headers: {
//         "Content-Type": "application/json",
//         "Transfer-Encoding": "chunked",
//       },
//     });
//   }

//   try {
//     const { id, partitionKey, message } = await req.json();

//     if (!id || !partitionKey || !message) {
//       console.error("Missing required fields:", { id, partitionKey, message });
//       return NextResponse.json(
//         { error: "id, partitionKey, and message are required" },
//         { status: 400 }
//       );
//     }

//     const database = client.database(databaseId);
//     const container = database.container(containerId);

//     // 1. Try to read existing doc
//     let { resource } = await container.item(id, partitionKey).read();

//     // 2. If not found → create new doc
//     if (!resource) {
//       const newItem = {
//         id,
//         partitionKey,
//         history: [],
//       };

//       const { resource: createdResource } = await container.items.create(newItem);
//       resource = createdResource;
//       console.log("Created new item in Cosmos DB:", resource);
//     }

//     // Ensure history array exists
//     resource.history = resource.history || [];

//     // 3. Append user message
//     resource.history.push({ role: "human", content: message });

//     // 4. Call backend (ensure correct endpoint - use /chat)
//     console.log("Calling backend /chat with history length:", resource.history.length);
//     const backendRes = await fetch("http://127.0.0.1:8000/chat/stream", {//http://localhost:7000
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({
//         message,
//         history: resource.history,
//         model: "gpt-4o-mini",
//         temperature: 0.7,
//       }),
//     });

//     if (!backendRes.ok) {
//       const text = await backendRes.text();
//       console.error("Backend returned error:", backendRes.status, text);
//       throw new Error(`Backend error: ${backendRes.status} ${text}`);
//     }

//     let backendData: any;

//     if (backendRes.headers.get("content-type")?.includes("application/json")) {
//     // Normal JSON response
//     backendData = await backendRes.json();
//     console.log("Backend JSON response:", backendData);
//     } else {
//     // Likely SSE/text-stream response
//     const text = await backendRes.text();
//     console.log("Backend raw stream response:", text);

//     // Try to extract the last JSON object from SSE
//     const lines = text.split("\n\n").filter(line => line.startsWith("data:"));
//     if (lines.length > 0) {
//         const lastLine = lines[lines.length - 1].replace("data: ", "").trim();
//         try {
//         backendData = JSON.parse(lastLine);
//         } catch (err) {
//         throw new Error(`Failed to parse SSE data: ${lastLine}`);
//         }
//     } else {
//         throw new Error("No data lines found in SSE response");
//     }
//     }

//     const aiReply = backendData.response || backendData.reply || backendData.content || "AI did not return a response.";
// // 5. Append AI reply
//     resource.history.push({ role: "ai", content: aiReply });
//     console.log("Appended AI reply:", aiReply);

//     // 6. Upsert (create if not exists, replace if exists)
//     const { resource: updated } = await container.items.upsert(resource);
//     console.log("Upserted item, history length:", updated?.history?.length);

//     // 7. Return updated history + reply (provide both keys for compatibility)
//     return NextResponse.json({
//       reply: aiReply,
//       aiReply: aiReply,
//       history: updated?.history,
//       model: backendData.model,
//       timestamp: backendData.timestamp,
//       tool_calls: backendData.tool_calls,
//     });
//   } catch (err: any) {
//     console.error("API /chat error:", err);
//     return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
//   }
// }


export async function POST(req: Request) {
  try {
    const { message, history, model, stream } = await req.json();

    console.log(
      `Calling backend /chat${stream ? "/stream" : ""} with history length: ${history.length}`
    );

    const backendRes = await fetch(
      `http://127.0.0.1:8000/chat${stream ? "/stream" : ""}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message,
          history,
          model,
        }),
      }
    );

    if (!backendRes.ok) {
      const text = await backendRes.text();
      throw new Error(`Backend error ${backendRes.status}: ${text}`);
    }

    let backendData: any;
    let accumulatedContent = "";

    const contentType = backendRes.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      // ✅ Non-streaming endpoint
      backendData = await backendRes.json();
      console.log("Backend JSON response:", backendData);

      accumulatedContent =
        backendData.response ||
        backendData.reply ||
        backendData.content ||
        "";
    } else {
      // ✅ Streaming endpoint (SSE)
      const text = await backendRes.text();
      console.log("Backend raw stream response:", text);

      const lines = text
        .split("\n\n")
        .filter((line) => line.startsWith("data:"));

      for (const line of lines) {
        const jsonStr = line.replace("data: ", "").trim();
        try {
          const data = JSON.parse(jsonStr);

          if (data.content) {
            accumulatedContent += data.content;
          }

          backendData = data; // keep metadata from last chunk
        } catch (err) {
          console.error("Failed to parse SSE line:", jsonStr, err);
        }
      }
    }

    const aiReply =
      accumulatedContent ||
      backendData?.response ||
      backendData?.reply ||
      "AI did not return a response.";

    console.log("Appended AI reply:", aiReply);

    return NextResponse.json({ aiReply });
  } catch (error: any) {
    console.error("API /chat error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}