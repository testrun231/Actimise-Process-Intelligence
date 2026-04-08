import { openai } from "@workspace/integrations-openai-ai-server";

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
  messages: { role: "user" | "assistant"; content: string }[],
  onChunk: (chunk: string) => void,
): Promise<string> {
  const stream = await openai.chat.completions.create({
    model: "gpt-5.2",
    max_completion_tokens: 8192,
    store: false,
    messages: [{ role: "system", content: systemPrompt }, ...messages],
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
