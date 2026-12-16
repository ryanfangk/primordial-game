# Video: building a strategy game with AI tools

Source Ryan shared (Dec 16, 2026): https://www.youtube.com/watch?v=B9NYy4Frxtw
Title: "如何用 GPT-6.3 Astra 手搓《全战三国》" (roughly "Hand-building Total War: Three Kingdoms with GPT-6.3 Astra"),
channel 小奇说, published Dec 14, 2026.

## What could and could not be read

- yt-dlp was installed, but this build server's network blocks youtube.com, so no transcript, captions or frames could be pulled.
- Opening the page in a cloud browser hit YouTube's "Sign in to confirm you're not a bot" wall, so the video could not be watched either. No sign-in was attempted.
- Only the page title and description were read. Everything below comes from those, plus general knowledge of the tools named. Details of the video's actual steps are unconfirmed.

## What the description shows

The video walks through recreating a large strategy game using an AI coding model (GPT 6.3 Astra with Codex) together with
Meshy (AI text/image to 3D model generation), Blender (cleanup, rigging, export) and Unreal Engine 5 (the engine).

## Ideas worth taking for Paleo-X

1. **An asset pipeline, not hand-placed boxes.** Generate a base mesh, clean it up in a DCC tool, then bring it into the engine.
   For Paleo-X that would mean: generate or sculpt a mesh, fix topology and scale in Blender, rig it, export glTF (.glb),
   and load it in Three.js with GLTFLoader. Today all Paleo-X meshes are procedural code; a glTF path would let artists or AI tools add detail.
2. **The AI model as the glue.** The coding model writes the engine-side code and tooling around assets. Paleo-X already works this way.
3. **Iterate in small playable steps.** Build, play, fix. Paleo-X does this with its automated play-test on every deploy.

Any asset made this way must still be original: no meshes, textures or names from Total War or any other game.

## What would help next

If Ryan pastes the transcript or lists the parts he found useful, they can be added here.

# Second video: a zombie game from 2 billion agent tokens

Source Ryan shared (Dec 16, 2026): https://www.youtube.com/watch?v=0UktUvk8eUE
Title: "What 2 Billion Codex Tokens Gets You: A Zombie Game", channel Web Dev Cody, 8:44 long.

## What could and could not be read

- yt-dlp was blocked by this server's network, as with the first video.
- In a cloud browser the player showed "Video unavailable" and captions were unavailable, so neither frames nor a transcript could be read.
- Only the title, length and channel were seen. The rest of this section is unconfirmed inference from the title.

## Likely takeaways (unconfirmed until the video is seen)

- A long-running AI coding agent can grow a playable game over many sessions; cost and scope need watching.
  Paleo-X keeps that in check with a small budget, an intent log (`intents/`) and an automated play-test on every deploy.
- Zombie-style chase pressure maps onto Paleo-X's stalking creature, but Paleo-X stays non-lethal toward creatures.

If Ryan shares the key points or a transcript, they belong here.
