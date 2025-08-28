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
}

export default function Home() {
  const { theme } = useTheme();
  const particleColor = theme === "dark" ? "#ffffff" : "#000000"; // White for dark, black for light

  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [provider, setProvider] = useState<"openai" | "gemini">("gemini");
  const [model, setModel] = useState(
    provider === "openai" ? "gpt-4o-mini" : "gemini-1.5-pro"
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingEnabled, setStreamingEnabled] = useState(true);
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
      await sendStreamingMessage(message, updatedHistory.slice(0, -1)); // Don't include the current message in history
    } else {
      await sendRegularMessage(message, updatedHistory.slice(0, -1));
    }
  };

  const sendStreamingMessage = async (userMessage: string, messageHistory: ChatMessage[]) => {
    setIsStreaming(true);
    
    // Create abort controller for canceling requests
    abortControllerRef.current = new AbortController();

    // Add empty AI message that we'll stream into
    const aiMessage: ChatMessage = { 
      role: "ai", 
      content: "", 
      isStreaming: true 
    };
    setHistory(prev => [...prev, aiMessage]);

    const requestBody = {
      message: userMessage,
      history: messageHistory,
      model: model,
      temperature: 0.7,
      stream: true,
    };

    try {
      const response = await fetch("http://localhost:8000/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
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

      while (true) {
        const { done, value } = await reader.read();
        
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              
              if (data.error) {
                throw new Error(data.error);
              }
              
              if (data.done) {
                // Streaming complete
                setHistory(prev => 
                  prev.map((msg, index) => 
                    index === prev.length - 1 
                      ? { ...msg, isStreaming: false }
                      : msg
                  )
                );
                setIsStreaming(false);
                return;
              }
              
              if (data.content) {
                // Directly append each chunk as it arrives (word by word)
                setHistory(prev => 
                  prev.map((msg, index) => 
                    index === prev.length - 1 
                      ? { ...msg, content: msg.content + data.content }
                      : msg
                  )
                );
              }
            } catch (parseError) {
              // Skip invalid JSON lines
              console.warn("Failed to parse streaming data:", parseError);
            }
          }
        }
      }
    } catch (error: unknown) {
      console.error("Streaming error:", error);
      
      if (error instanceof Error && error.name === 'AbortError') {
        // Request was cancelled
        setHistory(prev => 
          prev.map((msg, index) => 
            index === prev.length - 1 
              ? { ...msg, content: msg.content + " [Cancelled]", isStreaming: false }
              : msg
          )
        );
      } else {
        // Handle other errors
        const errorMessage = `Error: ${error instanceof Error ? error.message : "Could not get a response from the chatbot."}`;
        setHistory(prev => 
          prev.map((msg, index) => 
            index === prev.length - 1 
              ? { ...msg, content: errorMessage, isStreaming: false }
              : msg
          )
        );
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const sendRegularMessage = async (userMessage: string, messageHistory: ChatMessage[]) => {
    setIsStreaming(true);

    const requestBody = {
      message: userMessage,
      history: messageHistory,
      model: model,
      temperature: 0.7,
    };

    try {
      const response = await fetch("http://localhost:8000/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();
      
      const aiMessage: ChatMessage = {
        role: "ai",
        content: data.response || "Error: No response from AI.",
      };
      setHistory(prev => [...prev, aiMessage]);
    } catch (error) {
      console.error("Error sending message:", error);
      const errorMessage: ChatMessage = {
        role: "ai",
        content: "Error: Could not get a response from the chatbot.",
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
                    <div className="whitespace-pre-wrap">{chat.content}</div>
                    {chat.isStreaming && (
                      <div className="inline-block ml-1">
                        <div className="animate-pulse w-2 h-4 bg-gray-400 rounded inline-block"></div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          </main>

          <footer className="p-4 ">
            <div className="max-w-4xl mx-auto">
              {/* Status Bar */}
              {isStreaming && (
                <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {streamingEnabled ? "🔄 Streaming response..." : "⏳ Generating response..."}
                  </span>
                  {/* {streamingEnabled && (
                    <button
                      onClick={cancelStreaming}
                      className="bg-destructive text-destructive-foreground px-2 py-1 rounded text-xs hover:bg-destructive/90"
                    >
                      Cancel
                    </button>
                  )} */}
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