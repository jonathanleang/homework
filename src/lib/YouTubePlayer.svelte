<script>
  export let videoId = 'wa6Itbqw29g'
  export let src = ''
  export let title = 'Fun Video'
  export let onpick = null

  const base = import.meta.env.BASE_URL

  const videos = [
    { id: 'wa6Itbqw29g', view: 'youtube', title: 'Numberblocks: Shapes', short: 'Shapes', emoji: '🔷' },
    { id: 'aP-qKaig84M', view: 'youtube2', title: 'Bluey: 2 Hours', short: 'Bluey', emoji: '🐶' },
    { id: 'P9ptHAClC4Q', view: 'youtube3', title: 'Animal Classification', short: 'Animals', emoji: '🦁' },
    { id: 'HsLvHFW7k-Y', view: 'youtube4', title: 'Cloudbabies', short: 'Cloudbabies', emoji: '☁️' },
    { id: 'iH9jDCB2M3M', view: 'fishguys', title: 'The Fish Guys', short: 'Fish Guys', emoji: '🐠' },
  ]

  let currentId = videoId
  let lastPropId = videoId

  $: if (videoId !== lastPropId) {
    lastPropId = videoId
    currentId = videoId
  }
  $: current = videos.find((v) => v.id === currentId) || null
  $: bannerTitle = current ? current.title : title
  $: iframeSrc =
    src && String(src).trim().length > 0
      ? String(src)
      : 'https://www.youtube.com/embed/' + currentId + '?rel=0&modestbranding=1&playsinline=1'

  function pick(v) {
    if (typeof onpick === 'function') {
      onpick(v)
    } else {
      currentId = v.id
    }
  }
</script>

<div class="wrap">
  <div class="banner">
    <img class="banner-art" src={`${base}art/art-videos.png`} alt="" />
    <div class="banner-text">
      <span class="banner-kicker">📺 Video Time</span>
      <h1>{bannerTitle}</h1>
    </div>
    <span class="banner-star" aria-hidden="true">⭐</span>
  </div>

  <div class="player">
    <iframe
      src={iframeSrc}
      title={bannerTitle}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowfullscreen
    ></iframe>
  </div>

  <div class="switcher" aria-label="Pick a video">
    {#each videos as v}
      <button class="chan" class:active={v.id === currentId} on:click={() => pick(v)}>
        <span class="chan-emoji" aria-hidden="true">{v.emoji}</span>
        <span class="chan-name">{v.short}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .wrap {
    display: grid;
    gap: 1.1rem;
    justify-items: center;
    width: 100%;
  }
  .banner {
    width: 100%;
    max-width: 960px;
    display: flex;
    align-items: center;
    gap: 1rem;
    text-align: left;
    padding: 0.8rem 1.2rem;
    border-radius: 1.5rem;
    border: 3px solid #ffffff;
    background: linear-gradient(120deg, #f472b6 0%, #fb923c 50%, #a78bfa 100%);
    box-shadow: 0 10px 24px rgba(236, 72, 153, 0.28);
    box-sizing: border-box;
  }
  .banner-art {
    width: clamp(56px, 8vw, 84px);
    height: clamp(56px, 8vw, 84px);
    border-radius: 1.1rem;
    border: 3px solid #ffffff;
    box-shadow: 0 6px 14px rgba(30, 41, 59, 0.25);
    flex-shrink: 0;
  }
  .banner-text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 0.15rem;
  }
  .banner-kicker {
    font-size: 0.82rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.9);
  }
  .banner-text h1 {
    margin: 0;
    font-size: clamp(1.35rem, 3.2vw, 2.1rem);
    font-weight: 800;
    letter-spacing: -0.01em;
    color: #ffffff;
    text-shadow: 0 2px 6px rgba(30, 27, 75, 0.3);
  }
  .banner-star {
    font-size: clamp(1.6rem, 4vw, 2.4rem);
    flex-shrink: 0;
    filter: drop-shadow(0 3px 5px rgba(30, 41, 59, 0.3));
  }
  .player {
    width: 100%;
    max-width: 960px;
    aspect-ratio: 16 / 9;
    border-radius: 1.5rem;
    overflow: hidden;
    border: 4px solid #ffffff;
    box-shadow: 0 14px 32px rgba(30, 41, 59, 0.28);
    background: #000;
    box-sizing: border-box;
  }
  iframe {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
  }
  .switcher {
    width: 100%;
    max-width: 960px;
    display: flex;
    gap: 0.6rem;
    overflow-x: auto;
    padding: 0.25rem 0.15rem 0.6rem;
    scrollbar-width: thin;
    box-sizing: border-box;
  }
  .chan {
    flex: 1 0 auto;
    min-width: 96px;
    display: grid;
    justify-items: center;
    gap: 0.3rem;
    padding: 0.7rem 0.9rem;
    border-radius: 1.2rem;
    border: 3px solid #e0e7ff;
    background: #ffffff;
    font-family: inherit;
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.2s ease, background 0.2s ease;
  }
  .chan:hover {
    transform: translateY(-3px);
    box-shadow: 0 10px 20px rgba(79, 70, 229, 0.18);
  }
  .chan:active {
    transform: scale(0.95);
  }
  .chan.active {
    background: linear-gradient(135deg, #6366f1, #ec4899);
    border-color: #ffffff;
    box-shadow: 0 10px 22px rgba(99, 102, 241, 0.4);
  }
  .chan-emoji {
    font-size: 1.7rem;
    line-height: 1;
  }
  .chan-name {
    font-size: 0.85rem;
    font-weight: 800;
    color: #312e81;
    white-space: nowrap;
  }
  .chan.active .chan-name {
    color: #ffffff;
  }
</style>
