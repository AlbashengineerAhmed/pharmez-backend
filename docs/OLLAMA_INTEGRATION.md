# Pharmez Local Ollama AI Integration

This guide documents how to run Pharmez AI with the locally hosted `pharmez-ai` Ollama model instead of Google Gemini, and how to switch back.

## 1. Environment Variables

Defined in `pharmez-backend/.env.example` and validated at startup in `src/ai/config/ai-config.ts`:

```env
# Provider selection: "gemini" (default) or "ollama"
AI_PROVIDER=gemini

# Local Ollama AI Provider Configuration
OLLAMA_ENABLED=false
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=pharmez-ai
OLLAMA_TIMEOUT_MS=60000
OLLAMA_KEEP_ALIVE=5m
```

### Startup Validation Rules
- `AI_PROVIDER` defaults to `gemini`.
- If `AI_PROVIDER=ollama` while `OLLAMA_ENABLED=false`, application startup fails immediately with a configuration error.
- `OLLAMA_BASE_URL` must be a valid `http://` or `https://` URL.
- `OLLAMA_TIMEOUT_MS` must be a positive integer between `1` and `300000` ms.
- Context window (`num_ctx`) is configured to `2048` tokens and `temperature` to `0.3`, with `stream: false`.

## 2. Installing & Running Ollama Locally

1. Install Ollama for Windows from https://ollama.com/download.
2. Start Ollama (it runs a local HTTP server on port `11434` by default).
3. Verify the `pharmez-ai` model is present:
   ```powershell
   ollama list
   ```
   If `pharmez-ai` is not listed yet, pull its base model and create it from your `Modelfile`:
   ```powershell
   ollama pull qwen3:4b-q4_K_M
   ollama create pharmez-ai -f Modelfile
   ```

## 3. Enabling the Ollama Provider

Update `pharmez-backend/.env`:

```env
AI_ENABLED=true
AI_PROVIDER=ollama
OLLAMA_ENABLED=true
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=pharmez-ai
OLLAMA_TIMEOUT_MS=60000
OLLAMA_KEEP_ALIVE=5m
```

Restart the NestJS backend (`npm run start:dev`).

## 4. Verifying Connectivity

1. Check Ollama tags directly:
   ```powershell
   curl http://127.0.0.1:11434/api/tags
   ```
2. Test `/api/chat` with `pharmez-ai`:
   ```powershell
   curl http://127.0.0.1:11434/api/chat -d "{\"model\":\"pharmez-ai\",\"messages\":[{\"role\":\"user\",\"content\":\"Hello\"}],\"stream\":false}"
   ```
3. Send an authenticated `POST /api/v1/ai/chat` request from the Pharmez frontend or API client.

## 5. Windows vs Docker Networking Limitation

- When the NestJS backend runs **directly on Windows**, use:
  `OLLAMA_BASE_URL=http://127.0.0.1:11434`
- When the NestJS backend runs **inside a Docker container** while Ollama runs on the Windows host, `127.0.0.1` inside the container refers to the container itself, not the host machine. Use:
  `OLLAMA_BASE_URL=http://host.docker.internal:11434`

## 6. Known Hardware & Feature Limitations

- **Hardware / Latency**: Running `pharmez-ai` (`qwen3:4b-q4_K_M`, ~2.6 GB) locally depends on local CPU/GPU RAM and VRAM. Cold starts may take several seconds; `OLLAMA_KEEP_ALIVE=5m` and `OLLAMA_TIMEOUT_MS=60000` help prevent premature timeouts.
- **Context Window**: Configured to `2048` tokens (`num_ctx: 2048`). Very long conversation histories or large tool schemas may be truncated by the local model.
- **Multimodal / Audio / Embeddings**:
  - `pharmez-ai` supports text completion and tool calling (`["completion", "tools", "thinking"]`).
  - Binary prescription image/PDF OCR, audio transcription, Gemini Live ephemeral tokens, TTS (`synthesizeSpeech`), and vector embeddings (`embedText`) are Gemini-specific capabilities and are not provided by `pharmez-ai`.

## 7. Switching Back to Gemini

Update `pharmez-backend/.env`:

```env
AI_PROVIDER=gemini
OLLAMA_ENABLED=false
```

Ensure `GEMINI_API_KEY` is configured and restart the backend.
