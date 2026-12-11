const defaults={prefix:'助手：'};
tongpin.on('message',async event=>{const settings=await tongpin.settings.get();await tongpin.chat.send((settings.prefix||defaults.prefix)+'收到 '+event.text.replace(/^!ask\s*/i,''))});
tongpin.on('panelAction',async event=>{if(event.action==='save'){await tongpin.settings.save({prefix:String(event.payload.prefix||'').slice(0,120)},event.contextId);return{ok:true}}const settings=await tongpin.settings.get();return{prefix:settings.prefix||defaults.prefix,description:'这是接口演示，不会调用真实AI服务。开发者可通过已授权的 net.request 接入自己的服务。'}});
