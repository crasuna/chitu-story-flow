const until = Date.now() + 20000;
while (!window.GloableData?.getInstance().gameMainData?.Headr?.title || !window.Laya?.stage) {
    if (Date.now() > until) throw Error('橙光播放器未加载剧本');
    await new Promise(resolve => setTimeout(resolve, 100));
}
for (const file of ['/data/game.json', '/flow/g6.min.js']) {
    const result = await fetch(file);
    if (!result.ok) throw Error(file + ' ' + result.status);
}
if (location.origin !== 'https://chitu.local' || !document.querySelector('canvas')) throw Error('未进入原版游戏画布');
return { title: GloableData.getInstance().gameMainData.Headr.title, window: location.href, canvas: document.querySelector('canvas').width };
