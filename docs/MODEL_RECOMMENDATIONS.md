# AI Studio — Model Selection and Hardware Fit

- **Date**: 2026-12-12
- **Status**: Vision model installed; CatVTON and TripoSR selected, **not installed**
- **Hardware**: Intel Arc A750 (8 GB GDDR6, SYCL) + 16 GB system RAM, Windows

---

## 1. What the machine can actually run

| Component | Spec |
|---|---|
| GPU | Intel Arc A750 — **8 GB VRAM**, not 16 GB |
| System RAM | 16 GB |
| Current LLM server | `llama-server` b13171, Qwen2.5-VL-7B-Instruct Q4_K_M + F16 mmproj (`--device SYCL0 --n-gpu-layers 24 --ctx-size 8192 --image-max-tokens 1280 --no-mmproj-offload --flash-attn off`) |
| Notes | The 7B VLM occupies most of the 8 GB VRAM. Heavy generation workloads must run **one at a time** with the LLM stopped, or on the CPU. |

**Critical distinction**: `llama.cpp` runs language and vision-language models. It does **not** run Stable Diffusion / FLUX image generation. Image generation needs a diffusion runtime such as `stable-diffusion.cpp`, ComfyUI, or Diffusers.

---

## 2. Selected model for virtual try-on: **CatVTON**

**CatVTON** (ICLR 2025) is the selected image try-on model.

| Property | Value |
|---|---|
| Type | Diffusion virtual try-on (garment transfer) |
| Architecture | Lightweight concatenation model on Stable Diffusion 1.5 inpainting |
| Parameters | 899.06M total, 49.57M trainable |
| VRAM | **< 8 GB** at 1024×768 in `bf16` |
| Output | Person image wearing the supplied garment |
| Runtime | PyTorch + Diffusers (not llama.cpp) |
| Status | **Not installed** — requires approval before download |

**Why this model**:
- It is purpose-built for garment try-on rather than generic text-to-image.
- It fits the 8 GB VRAM limit; larger try-on systems (IDM-VTON, OOTDiffusion dual-UNet pipelines) target 12–24 GB.
- It provides a ComfyUI workflow and a Gradio app, which fits the project's local-first setup.
- Parameters and inference cost are documented by the authors, unlike many “lightweight” alternatives.

**Arc A750 caveat (important)**:
- CatVTON is officially used with CUDA or CPU PyTorch. Intel Arc support requires an experimental PyTorch XPU / IPEX setup.
- If XPU is unstable, run CatVTON on the **CPU**: it is slow (minutes per image) but functional. VRAM does not help in that case.
- Automatic garment masks in the Gradio app use SCHP and DensePose. These dependencies are additional and are not installed.

**Planned integration** (after approval):
1. Create a dedicated Python 3.11/3.12 environment for diffusion (separate from the FastAPI backend environment).
2. Install PyTorch (XPU build if validated on this driver, otherwise CPU) and the CatVTON dependencies.
3. Download the CatVTON weights and the SD 1.5 inpainting base (several GB).
4. Expose try-on generation through `POST /generate/tryon` (currently returns `501`).
5. Keep the LLM stopped while CatVTON runs on the GPU.

---

## 3. Selected model for 3D generation: **TripoSR**

| Property | Value |
|---|---|
| Type | Single-image to 3D mesh (NeRF-based reconstruction) |
| VRAM | ~6 GB (CPU fallback available) |
| Output | OBJ / GLB mesh |
| Runtime | PyTorch (not llama.cpp) |
| Status | **Not installed** — requires approval before download |

**Why this model**:
- It is fast (seconds per object on a supported GPU) and light enough for 8 GB VRAM.
- It runs on CPU when the GPU is occupied by llama.cpp, which matters on this machine.
- Alternatives such as Stable Fast 3D and TRELLIS depend on CUDA-only rasterizers (`nvdiffrast`) and are not practical on an Intel Arc + Windows system.

**Integration note**: the existing `/avatar/{id}/generate-mesh` endpoint currently produces a procedural placeholder box. TripoSR would replace that placeholder with a real image-to-3D reconstruction. The avatar registry is not yet wired to a mesh viewer that loads OBJ files.

---

## 4. Installed body-estimation model: **Qwen2.5-VL-7B-Instruct (GGUF)**

Installed on 2026-12-12 with user approval and verified with real inference. The
server reports `vision: true` in `/props`.

| Property | Value |
|---|---|
| Files | `Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf` (4,683,072,032 bytes) + `mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf` (1,354,162,912 bytes) |
| Location | `E:\AI Models\llama.cpp\models\Qwen2.5-VL-7B-Instruct-GGUF` |
| Runtime | `llama-server` b13171, SYCL0, 24 GPU layers, 8192 context |
| Stability flags | `--image-max-tokens 1280 --no-mmproj-offload --flash-attn off` |
| Latency (Arc A750) | ~73 s first uncached vision prompt (~1,280 image tokens); 46 s through the browser; ~3 s when llama.cpp reuses the prompt cache |
| Status | **Installed and verified** |

**Stability note**: the initial configuration (16,384 context with the mmproj on
the GPU) crashed the Intel Level Zero driver (`DEVICE_LOST`) after four
consecutive vision requests. The reduced configuration above survived repeated
vision requests (including four back-to-back prompts) and stayed healthy.
`--image-min-tokens 1024` remains available if grounding accuracy is
insufficient; llama.cpp warns that Qwen-VL needs at least 1024 image tokens for
grounding tasks.

**Accuracy caveat**: on the test photo the 7B model produced valid JSON and
plausible measurements but misdescribed the framing ("from the waist up" for a
full-body photo). Measurements are approximate, not metrology, and the UI labels
them as such.

The backend returns **HTTP 422** when the loaded model is text-only, **503**
when llama.cpp is unreachable, and **502** for invalid model output. It
downscales uploads to at most 1024 px before sending them to the VLM.

Alternatives for lower VRAM (not installed): Qwen2.5-VL-3B-Instruct Q4
(~2.5 GB), MiniCPM-V 2.6 Q4 (~3 GB).

---

## 5. Optional general image generation (not required for try-on)

If general image generation is needed later (not garment try-on):

| Model | Runtime | Fit on A750 |
|---|---|---|
| SDXL 1.0 GGUF Q4_K_M / Q5_K_M | `stable-diffusion.cpp` (Vulkan/SYCL) | Good: roughly 5–6 GB; preferred fallback |
| SD 1.5 GGUF Q4_K_M | `stable-diffusion.cpp` | Very comfortable, lower quality |
| FLUX.1 schnell/dev Q4 | `stable-diffusion.cpp` with `--offload-to-cpu` | Possible but slow with 16 GB RAM; not a primary choice |

**Not recommended**: running FLUX.1 at Q4 as “comfortable” on 8 GB. The previous version of this document incorrectly claimed 10–12 GB VRAM headroom and suggested `llama-cpp-python`; both were wrong.

---

## 6. VRAM strategy

The machine cannot run the LLM and a diffusion model on the GPU at the same time:

1. **Vision body estimation / text tasks**: `llama-server` with Qwen2.5-VL-7B (current setup).
2. **Try-on image generation**: stop `llama-server`; run CatVTON on the GPU (XPU) or CPU.
3. **3D reconstruction**: run TripoSR on the CPU while the LLM keeps the GPU, or stop the LLM and use the GPU.

The VLM GGUF files live outside the repository (`E:\AI Models`) and are not
committed. CatVTON and TripoSR weights have not been downloaded.

---

## 7. Next steps (approval required)

1. Approve downloading CatVTON + SD 1.5 inpainting weights and TripoSR weights.
2. Validate PyTorch XPU on the installed Arc driver; fall back to CPU if needed.
3. Implement `POST /generate/tryon` with CatVTON.
4. Implement real image-to-3D generation for `/avatar/{id}/generate-mesh` with TripoSR.
5. Configure a reachable llama.cpp endpoint for deployed users (user-provided CORS endpoint or a remote host) and wire the upload UI.

## References

- CatVTON: https://github.com/Zheng-Chong/CatVTON (ICLR 2025, < 8 GB VRAM at 1024×768)
- TripoSR: https://github.com/VAST-AI-Research/TripoSR
- Qwen2.5-VL GGUF: https://huggingface.co/ggml-org/Qwen2.5-VL-7B-Instruct-GGUF
- stable-diffusion.cpp: https://github.com/leejet/stable-diffusion.cpp
- llama.cpp server API: https://github.com/ggml-org/llama.cpp/tree/master/tools/server
