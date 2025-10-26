// chatbot_agent.js
import { z } from "zod";
import { StateGraph, MemorySaver } from "@langchain/langgraph";
import { ChatGroq } from "@langchain/groq";
import fetch from "node-fetch";
import "dotenv/config";

// ==============================
// 🧩 Define the Chatbot State Schema
// ==============================
const ChatbotState = z.object({
  responses: z.array(z.string()),
  userInputs: z.array(z.string()),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "tool"]),
        content: z.string(),
      })
    )
    .optional(),
  toolResults: z.array(z.any()).optional(),
  metadata: z.record(z.any()).optional(),
});

// ==============================
// ⚙️ Setup Core Dependencies
// ==============================
const llm = new ChatGroq({
  model: "llama-3.3-70b-versatile",
  temperature: 0,
  apiKey: process.env.GROQ_API_KEY,
});

const checkpointer = new MemorySaver();
const BASE_URL = process.env.API_URL || "http://localhost:8180";

// ==============================
// 🛠️ Tool Implementations
// ==============================
async function getTransactions() {
  const res = await fetch(`${BASE_URL}/account/transactions`);
  return res.json();
}

async function getAccountDetails() {
  const res = await fetch(`${BASE_URL}/dashboard/account`);
  return res.json();
}

async function getUserDetails() {
  const res = await fetch(`${BASE_URL}/dashboard/user`);
  return res.json();
}

// ==============================
// 🧩 Define Nodes
// ==============================
const startNode = async (state) => {
  return state;
};

const chatNode = async (state) => {
  const latestInput = state.userInputs[state.userInputs.length - 1];

  // Ask LLM to decide if a tool is needed
  const response = await llm.invoke([
    {
      role: "system",
      content: `You are a banking chatbot. 
If the user asks for transactions, account details, or user details, 
respond ONLY with JSON in the form:
{ "toolName": "getTransactions|getAccountDetails|getUserDetails", "args": {} }
Otherwise, answer normally.`,
    },
    { role: "user", content: latestInput },
  ]);

  let toolNeeded = false;
  try {
    const parsed = JSON.parse(response.content);
    if (parsed.toolName) {
      toolNeeded = true;
      state.metadata.toolName = parsed.toolName;
      Object.assign(state.metadata, parsed.args || {});
    }
  } catch (e) {
    // Not JSON, treat as normal chat
    state.responses.push(response.content);
    state.conversationHistory = state.conversationHistory || [];
    state.conversationHistory.push({ role: "user", content: latestInput });
    state.conversationHistory.push({ role: "assistant", content: response.content });
  }

  return toolNeeded ? { ...state, next: "toolNode" } : state;
};

const toolNode = async (state) => {
  console.log("🔧 Tool node activated");
  const toolName = state.metadata?.toolName;
  let result;

  switch (toolName) {
    case "getTransactions":
      result = await getTransactions();
      break;
    case "getAccountDetails":
      result = await getAccountDetails();
      break;
    case "getUserDetails":
      result = await getUserDetails();
      break;
    default:
      result = { error: "Unknown tool requested" };
  }

  state.toolResults = state.toolResults || [];
  state.toolResults.push({ tool: toolName, result });

  // Add tool output into conversation history so LLM can use it
  state.conversationHistory = state.conversationHistory || [];
  state.conversationHistory.push({
    role: "tool",
    content: JSON.stringify(result),
  });

  return { ...state, next: "chatNode" }; // loop back
};

// ==============================
// 🔄 Graph Wiring
// ==============================
const workflow = new StateGraph(ChatbotState)
  .addNode("start", startNode)
  .addNode("chatNode", chatNode)
  .addNode("toolNode", toolNode)
  .addEdge("start", "chatNode")
  .addConditionalEdges("chatNode", (state) => {
    return state.next === "toolNode" ? "toolNode" : "end";
  })
  .addEdge("toolNode", "chatNode")
  .setEntryPoint("start");

// ==============================
// 🚀 Create Runnable Agent
// ==============================
export const chatbotAgent = workflow.compile({ checkpointer });

// ==============================
// 🖥️ Example Usage (CLI)
// ==============================
import readline from "readline";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

let state = {
  responses: [],
  userInputs: [],
  conversationHistory: [],
  toolResults: [],
  metadata: { sessionId: "adi-session-1" },
};

console.log("🤖 Chatbot ready! Type 'exit' to quit.\n");

const ask = () => {
  rl.question("You: ", async (input) => {
    if (input.toLowerCase() === "exit") {
      console.log("👋 Goodbye!");
      rl.close();
      return;
    }

    state.userInputs.push(input);

    state = await chatbotAgent.invoke(state, {
      configurable: { thread_id: "adi-thread-1" },
    });

    const latestResponse = state.responses[state.responses.length - 1];
    if (latestResponse) {
      console.log("Bot:", latestResponse, "\n");
    }

    ask();
  });
};

ask();
