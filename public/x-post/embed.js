const status = document.getElementById('status');
const fallback = document.getElementById('fallback');
const params = new URLSearchParams(window.location.search);
const postId = params.get('id') ?? '';
const compact = params.get('view') === 'card';

if (compact) {
  document.documentElement.classList.add('venue-card');
  const fit = () => {
    const width = Math.min(550, Math.max(250, document.documentElement.clientWidth));
    const scale = document.documentElement.clientWidth / width;
    document.documentElement.style.setProperty('--post-width', width + 'px');
    document.documentElement.style.setProperty('--post-scale', scale);
  };
  fit();
  window.addEventListener('resize', fit);
}

if (!/^\d{15,22}$/.test(postId)) {
  status.textContent = '元投稿が見つかりませんでした。';
} else {
  document.getElementById('original').href = 'https://x.com/i/web/status/' + postId;
  const showUnavailable = () => {
    status.textContent = compact ? '料理写真を表示できません' : 'Xの埋め込みを表示できませんでした。';
    fallback.hidden = false;
  };
  const timeout = window.setTimeout(showUnavailable, 12_000);
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://platform.twitter.com/widgets.js';
  script.addEventListener('error', () => {
    window.clearTimeout(timeout);
    showUnavailable();
  }, { once: true });
  script.addEventListener('load', () => {
    window.twttr?.ready(async x => {
      try {
        const post = await x.widgets.createTweet(postId, document.getElementById('post'), {
          align: 'center',
          conversation: 'none',
          dnt: true,
          lang: 'ja',
          theme: 'light',
          width: compact ? Math.min(550, Math.max(250, document.documentElement.clientWidth)) : 550,
        });
        if (!post) {
          showUnavailable();
          return;
        }
        status.hidden = true;
        fallback.hidden = true;
      } catch {
        showUnavailable();
      } finally {
        window.clearTimeout(timeout);
      }
    });
  }, { once: true });
  document.head.append(script);
}
