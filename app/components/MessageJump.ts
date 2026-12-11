export type MessageLocation={room:string,group:string,id:number,request:number};

export function revealChatMessage(container:Element|null,id:number){
 const node=container?.querySelector<HTMLElement>('[data-message-id="'+id+'"]');
 if(!node)return false;
 node.scrollIntoView({block:'center',inline:'nearest'});
 node.classList.remove('inbox-message-focus');
 // Restart the highlight when the user opens the same notice again.
 void node.offsetWidth;
 node.classList.add('inbox-message-focus');
 node.addEventListener('animationend',()=>node.classList.remove('inbox-message-focus'),{once:true});
 return true;
}
