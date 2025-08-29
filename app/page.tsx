"use client";

import { useState, useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { ModeToggle } from "@/components/theme-toggle";
import { Particles } from "@/components/magicui/particles";
import { AnimatedThemeToggler } from "@/components/magicui/animated-theme-toggler";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Settings, Plus, ArrowUpCircle } from "lucide-react";

interface ChatMessage {
  role: "human" | "ai";
  content: string;
  isStreaming?: boolean;
  model?: string;
  timestamp?: string;
  tool_calls?: any[];
}

async function sendChatMessage(message: string) {
  const id = "1";
  const partitionKey = "1";

  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, partitionKey, message }),
  });

  if (!res.ok) {
    throw new Error(`Error: ${res.statusText}`);
  }

  const data = await res.json();
  console.log("Print 2 from page.tsx - Received data:", data); // Debug print
  console.log("AI Reply from backend:", data.aiReply); // Print aiReply

  return {
    reply: data.aiReply, // Using aiReply from the response
    history: data.history,
    model: data.model,
    timestamp: data.timestamp,
    tool_calls: data.tool_calls
  };
    

}

export default function Home() {
  // Add error state
  const [error, setError] = useState<string>("");
  const { theme } = useTheme();
  const particleColor = theme === "dark" ? "#ffffff" : "#000000"; // White for dark, black for light

  const [id, setId] = useState("1");
  const [partitionKey, setPartitionKey] = useState("1");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState("");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [provider, setProvider] = useState<"openai" | "gemini">("gemini");
  const [model, setModel] = useState(
    provider === "openai" ? "gpt-4o-mini" : "gemini-1.5-pro"
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingEnabled, setStreamingEnabled] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (provider === "openai") {
      setModel("gpt-4o-mini");
    } else if (provider === "gemini") {
      setModel("gemini-1.5-pro");
    }
  }, [provider]);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history]);

  const sendMessage = async () => {
    if (message.trim() === "" || isStreaming) return;

    const userMessage: ChatMessage = { role: "human", content: message };
    const updatedHistory = [...history, userMessage];
    setHistory(updatedHistory);
    setMessage("");

    if (streamingEnabled) {
      await sendStreamingMessage(message, updatedHistory.slice(0, -1));
    } else {
      await sendRegularMessage(message, updatedHistory.slice(0, -1));  // Use sendRegularMessage instead
    }
  };

  // Update the sendStreamingMessage function
  const sendStreamingMessage = async (userMessage: string, messageHistory: ChatMessage[]) => {
    setIsStreaming(true);
    abortControllerRef.current = new AbortController();

    // Initialize AI message with some initial content
    const aiMessage: ChatMessage = { 
      role: "ai", 
      content: "Loading...", // Add initial content
      isStreaming: true 
    };
    setHistory(prev => [...prev, aiMessage]);

    try {
      const response = await fetch("/api/chat?stream=true", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: "1",
          partitionKey: "1",
          message: userMessage,
          history: messageHistory,
          model: model,
          temperature: 0.7,
          stream: true
        }),
        signal: abortControllerRef.current.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      
      if (!reader) {
        throw new Error("No response body reader available");
      }

      let accumulatedContent = ""; // Track accumulated content

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              console.log("Received chunk:", data); // Debug log

              if (data.done) {
                setHistory(prev =>
                  prev.map((msg, i) =>
                    i === prev.length - 1 ? 
                    { 
                      ...msg, 
                      isStreaming: false,
                      content: accumulatedContent || "No response received" 
                    } : msg
                  )
                );
                setIsStreaming(false);
                return;
              }

              if (data.content) {
                accumulatedContent += data.content; // Accumulate content
                setHistory(prev =>
                  prev.map((msg, i) =>
                    i === prev.length - 1 ? 
                    { ...msg, content: accumulatedContent } : msg
                  )
                );
              }
            } catch (error) {
              console.error("Error parsing chunk:", error);
            }
          }
        }
      }
    } catch (err) {
      console.error("Streaming error:", err);
      // Update message with error
      setHistory(prev =>
        prev.map((msg, i) =>
          i === prev.length - 1 ? 
          { 
            ...msg, 
            content: `Error: ${err.message}`,
            isStreaming: false 
          } : msg
        )
      );
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const sendRegularMessage = async (userMessage: string, messageHistory: ChatMessage[]) => {
    setIsStreaming(true);

    try {
      // First, log the outgoing request
      console.log("Sending request with:", {
        message: userMessage,
        history: messageHistory,
        model: model
      });

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: "1",
          partitionKey: "1",
          message: userMessage,
          history: messageHistory,
          model: model,
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      // Add more detailed logging
      console.log("API Response Structure:", {
        hasAiReply: !!data.aiReply,
        aiReplyType: typeof data.aiReply,
        fullData: data
      });

      if (!data.aiReply) {
        throw new Error("No AI reply received in response");
      }

      const aiMessage: ChatMessage = {
        role: "ai",
        content: data.aiReply,  // Remove the OR fallback to catch errors
        model: data.model || model,
        timestamp: data.timestamp || new Date().toISOString(),
        tool_calls: data.tool_calls || []
      };

      // Log the message before updating state
      console.log("Adding AI message to history:", aiMessage);

      setHistory(prev => {
        const newHistory = [...prev, aiMessage];
        return newHistory;
      });

    } catch (error) {
      console.error("Error in sendRegularMessage:", error);
      const errorMessage: ChatMessage = {
        role: "ai",
        content: `Error: ${error.message}`,
      };
      setHistory(prev => [...prev, errorMessage]);
    } finally {
      setIsStreaming(false);
    }
  };

  const cancelStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const clearHistory = () => {
    if (!isStreaming) {
      setHistory([]);
    }
  };

  return (
    <div className="fixed inset-0 flex flex-col w-screen h-screen overflow-hidden">
      <Particles
        className="fixed inset-0 -z-10"
        quantity={100}
        ease={80}
        color={particleColor}
        refresh={true}
      />
      <div className="relative z-0 flex flex-col flex-1 h-full">
        <header className="p-4 flex justify-between items-center border-b border-border">
        <h1 className="text-xl font-bold">AI Chat {streamingEnabled ? "(Streaming)" : "(Regular)"}</h1>
        
        <div className="flex items-center space-x-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" disabled={isStreaming}>
                <Settings className="h-5 w-5" />
                <span className="sr-only">Settings</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56">
              <DropdownMenuLabel>Settings</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={streamingEnabled}
                onCheckedChange={setStreamingEnabled}
                disabled={isStreaming}
              >
                Streaming
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>AI Provider</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={provider}
                onValueChange={(value) => setProvider(value as "openai" | "gemini")}
              >
                <DropdownMenuRadioItem value="openai" disabled={isStreaming}>
                  OpenAI
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="gemini" disabled={isStreaming}>
                  Gemini
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <AnimatedThemeToggler />
        </div>
      </header>

      {history.length === 0 ? (
        <div className="flex flex-col flex-1 justify-center items-center p-4">
          <div className="text-center text-gray-400 mb-8">
            <p className="text-lg">Welcome to AI Chat!</p>
            <p className="text-sm">
              {streamingEnabled ? "Streaming is enabled - you'll see responses in real-time" : "Regular mode - responses will appear all at once"}
            </p>
          </div>
          <footer className="p-4 w-full max-w-4xl">
            <div className="max-w-4xl mx-auto">
              {/* Status Bar */}
              {isStreaming && (
                <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {streamingEnabled ? "🔄 Streaming response..." : "⏳ Generating response..."}
                  </span>
                  {streamingEnabled && (
                    <button
                      onClick={cancelStreaming}
                      className="bg-destructive text-destructive-foreground px-2 py-1 rounded text-xs hover:bg-destructive/90"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
              
              {/* Input Area */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    className="flex-1 border border-input bg-background text-foreground rounded-md p-3 pr-10 focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-muted disabled:cursor-not-allowed w-full"
                    placeholder={isStreaming ? "Please wait..." : "Type your message..."}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    disabled={isStreaming}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={sendMessage}
                    disabled={isStreaming || message.trim() === ""}
                    className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full h-8 w-8"
                  >
                    <ArrowUpCircle className="h-5 w-5" />
                    <span className="sr-only">Send Message</span>
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={clearHistory}
                  disabled={isStreaming}
                  className="ml-2"
                  title="Clear chat history"
                >
                  <Plus className="h-5 w-5" />
                  <span className="sr-only">Clear History</span>
                </Button>
              </div>
              
              {/* Model Info */}
              <div className="mt-2 text-xs text-muted-foreground text-center">
                Using {model} • {streamingEnabled ? "Streaming Mode" : "Regular Mode"}
              </div>
            </div>
          </footer>
        </div>
      ) : (
        <>
          <main className="flex-1 overflow-y-auto p-4 flex justify-center">
            <div className="w-full max-w-4xl space-y-4">
              {history.map((chat, index) => (
                <div
                  key={index}
                  className={`flex ${
                    chat.role === "human" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-2xl p-3 rounded-lg relative ${
                      chat.role === "human"
                        ? "bg-gray-700 text-white"
                        : "bg-gray-700 text-white"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">
                      {chat.isStreaming ? (
                        <div>
                          {chat.content || "Loading..."}
                          <div className="animate-pulse w-2 h-4 bg-gray-400 rounded inline-block ml-1"/>
                        </div>
                      ) : (
                        <div>{chat.content || "No content available"}</div>
                      )}
                    </div>
                    {chat.isStreaming && (
                      <div className="inline-block ml-1">
                        <div className="animate-pulse w-2 h-4 bg-gray-400 rounded inline-block"></div>
                      </div>
                    )}
                    {chat.role === "ai" && chat.timestamp && (
                      <div className="text-xs text-gray-400 mt-1">
                        {new Date(chat.timestamp).toLocaleTimeString()}
                        {chat.model && ` • ${chat.model}`}
                      </div>
                    )}
                    {chat.tool_calls && chat.tool_calls.length > 0 && (
                      <div className="text-xs text-gray-400 mt-1">
                        Tools used: {chat.tool_calls.length}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          </main>

          <footer className="p-4">
            <div className="max-w-4xl mx-auto">
              {/* Status Bar */}
              {isStreaming && (
                <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {streamingEnabled ? "🔄 Streaming response..." : "⏳ Generating response..."}
                  </span>
                </div>
              )}
              
              {/* Input Area */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    className="flex-1 border border-input bg-background text-foreground rounded-md p-3 pr-10 focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-muted disabled:cursor-not-allowed w-full"
                    placeholder={isStreaming ? "Please wait..." : "Type your message..."}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    disabled={isStreaming}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={sendMessage}
                    disabled={isStreaming || message.trim() === ""}
                    className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full h-8 w-8"
                  >
                    <ArrowUpCircle className="h-5 w-5" />
                    <span className="sr-only">Send Message</span>
                  </Button>
                </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={clearHistory}
                        disabled={isStreaming}
                        className="ml-2"
                        title="Clear chat history"
                      >
                        <Plus className="h-5 w-5" />
                        <span className="sr-only">Clear History</span>
                      </Button>
                    </div>
                    
                    {/* Model Info */}
                    <div className="mt-2 text-xs text-muted-foreground text-center">
                      Using {model} • {streamingEnabled ? "Streaming Mode" : "Regular Mode"}
                    </div>
                  </div>
                </footer>
              </>
            )}
            </div>
          </div>
        );
      }