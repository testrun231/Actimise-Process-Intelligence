import { openai } from "@workspace/integrations-openai-ai-server";

type TextMessage = { role: "user" | "assistant"; content: string };
type VisionImageUrl = { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } };
type VisionText = { type: "text"; text: string };
type VisionContent = (VisionText | VisionImageUrl)[];
type AnyMessage = { role: "user" | "assistant"; content: string | VisionContent };

export async function generateText(systemPrompt: string, userPrompt: string, maxTokens = 8192): Promise<string> {
  const response = await openai.chat.completions.create({
    model: "gpt-5.2",
    max_completion_tokens: maxTokens,
    store: false,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });
  return response.choices[0]?.message?.content ?? "";
}

export async function streamText(
  systemPrompt: string,
  messages: TextMessage[],
  onChunk: (chunk: string) => void,
  lastMessageImages?: string[],
): Promise<string> {
  const formattedMessages: AnyMessage[] = messages.map((m, idx) => {
    const isLast = idx === messages.length - 1;
    if (isLast && m.role === "user" && lastMessageImages && lastMessageImages.length > 0) {
      const content: VisionContent = [
        { type: "text", text: m.content },
        ...lastMessageImages.slice(0, 4).map((dataUrl): VisionImageUrl => ({
          type: "image_url",
          image_url: { url: dataUrl, detail: "auto" },
        })),
      ];
      return { role: "user", content };
    }
    return m;
  });

  const stream = await openai.chat.completions.create({
    model: "gpt-5.2",
    max_completion_tokens: 8192,
    store: false,
    messages: [{ role: "system", content: systemPrompt }, ...formattedMessages] as any,
    stream: true,
  });

  let fullResponse = "";
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (content) {
      fullResponse += content;
      onChunk(content);
    }
  }
  return fullResponse;
}
