namespace UiChanger {
  // content script側で状態問い合わせに応答するlistenerを登録する。
  // chrome.runtime.onMessageは引数で受け取り、テストでは偽物のeventを渡せるようにする。返り値で登録を解除できる。
  export function listenForStatusRequests(
    onMessage: UiChangerMessageEvent,
    getSnapshot: () => StatusResponse,
  ): Unsubscribe {
    const listener: UiChangerMessageListener = (message, _sender, sendResponse) => {
      if (!isStatusRequest(message)) {
        // 他のメッセージには応答せず、他のlistenerへ任せる。
        return undefined;
      }
      sendResponse(getSnapshot());
      // 同期的に応答したため、非同期応答用にチャンネルを開けておく必要はない。
      return false;
    };
    onMessage.addListener(listener);
    return () => onMessage.removeListener(listener);
  }
}
