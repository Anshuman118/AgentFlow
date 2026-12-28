self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("AgentFlow", {
      body: "Check your private review queue.",
      tag: "agentflow",
      icon: "/favicon.svg",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow("/#queue"));
});
