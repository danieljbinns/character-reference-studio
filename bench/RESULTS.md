# First benchmark run (v3.2.0, 2 Dec 2026)

Synthetic set, 16 images, 7 models, concurrency 3, retries 0, neutral prompt. 112 calls, 0.0937 pollen from usage.
Both-correct = angle and framing both right. Failed or refused calls count as wrong.

| Model | Angle | Framing | Both | Pollen/correct | Median ms | Fail/refusal |
|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | 16/16 | 15/16 | 15/16 | 0.001026 | 511 | 0% |
| openai/gpt-6.1-terra | 16/16 | 15/16 | 15/16 | 0.001987 | 1990 | 0% |
| z-ai/glm-5.3-flash | 15/16 | 13/16 | 13/16 | 0.000658 | 452 | 0% |
| openai/gpt-5.4-mini | 16/16 | 13/16 | 13/16 | 0.001591 | 2110 | 0% |
| openai/gpt-5-nano | 16/16 | 9/16 | 9/16 | 0.001049 | 708 | 0% |
| openai/gpt-6-luna | 16/16 | 7/16 | 7/16 | 0.000511 | 272 | 0% |
| openai/gpt-5.4-nano (old default) | 11/16 | 9/16 | 6/16 | 0.001045 | 355 | 0% |

Caveats: 16 images is a small sample, and the images are stylized, so treat it as a screen rather than proof. Latencies may be flattered by provider-side caching because an earlier aborted run sent the same images. Re-run on your own labeled photos before relying on it.
