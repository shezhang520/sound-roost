'use client';
import './capture-source.css';
import {CaptureSourcePicker,useCaptureSourcePicker} from './components/CaptureSourcePicker';
import {hasTongpinScreenPicker} from '../lib/desktop-screen';
import {channelInviteInput,isChannelConnectionInvite} from '../lib/channel-invite.mjs';
import {openNightVoice} from '../lib/night-voice.mjs';
import {watchNetworkSample} from '../lib/watch-network.mjs';
import {watchAddress} from '../lib/watch-policy.mjs';
import {bilibiliShortURL,bilibiliVideo} from '../lib/watch-bilibili.mjs';
import {BilibiliWatch} from './components/BilibiliWatch';
import {watchErrorMessage} from '../lib/watch-errors.mjs';
import {TEXT_ONLY_GROUP} from '../lib/channel-groups.mjs';
import {WatchApproval} from './components/WatchApproval';
import './friends-layout.css';
import './workspace.css';
import './desktop-chrome.css';
import {DesktopResizeHandles,DesktopTitleBar,desktopCommand,onDesktopMessage,useDesktopChrome,useDesktopInbox,type ActionInboxEntry,type InboxEntry} from './components/DesktopTitleBar';
import {useDesktopWeather} from './components/DesktopWeather';
import {DesktopShortcutSettings,useDesktopShortcuts} from './components/DesktopShortcuts';
import {ActivitySelector,ActivitySetting,useDesktopActivity} from './components/DesktopActivity';
import {CompanionSkinSetting,useCompanionSkin,type CompanionChannelChoice} from './components/DesktopCompanion';
import {revealChatMessage,type MessageLocation} from './components/MessageJump';
import {useDesktopHistory} from '../hooks/use-desktop-history';
import {Unread,WorkspaceNavigation,WorkspaceDirectory,useWorkspacePreferences,workspaceKey,type WorkspaceView,type WorkspaceChannel,type WorkspaceFriend,type ChannelAvailability} from './components/SocialWorkspace';
import {ChannelGroupPanel,ChannelRoomStrip,ChannelRoster,groupName,useChannelGroups,type Group,type GroupTarget,type RosterMember} from './components/ChannelWorkspace';
import {WorkspacePanelDivider} from './components/WorkspacePanelDivider';
import {ChannelGroupChat} from './components/ChannelGroupChat';
import {AnnouncementArea} from './components/AnnouncementArea';
import {FriendCallDock,useFriendCall} from './components/FriendCall';
import type {AnnouncementLink} from './components/AnnouncementCitation';
import {BellOff,Inbox,Layers,Megaphone,Phone,UserMinus} from 'lucide-react';
import {ContextMenu,copyText} from './components/ContextMenu';
import {LoadingRing} from './components/LoadingRing';
import {ChannelCreateForm,ChannelDialogTabs,ChannelFileOptions,ChannelNetworkFields,type RoomMapping} from './components/ChannelCreation';
import {FriendChat} from './components/FriendChat';import {ChannelAnnouncement} from './components/ChannelAnnouncement';
import {ChannelSounds} from '../lib/channel-notices.mjs';
import {ChannelSoundSettings} from './components/ChannelSoundSettings';
import {RemoveFriend,requestRemoveFriend} from './components/RemoveFriend';
import {ChannelMemberProfile,MemberProfile} from './components/MemberProfile';
import {WatchVideo} from './components/WatchVideo';
import {useWatchAudio} from '../hooks/use-watch-audio';
import {useChannelAudio} from '../hooks/use-channel-audio';
import {MicrophoneIcon,VoiceActivity} from './components/VoiceActivity';
import {RoomMusicPlayer} from './components/RoomMusicPlayer';
import {chatMentionKind,decodeChat} from '../lib/chat-format.mjs';
import {MusicFocus,musicTag,musicLabel} from '../lib/music-focus.mjs';
import {ChatComposer,useChatImageDraft} from './components/ChatComposer';
import {RoomAvatarEditor} from './components/RoomAvatarEditor';
import {cleanRoom,loadRoomProfile,saveRoomProfile,profileMessage} from '../lib/room-profile';
import {tr as lt,getLanguage as uiLocale} from "../lib/language.mjs";

import {LanguageSettings,useLanguage} from './components/LanguageSettings';
import {AuthorInfo} from './components/AuthorInfo';
import {WelcomeTour,tourPageKey,tourPages,tourSeen,type TourPage} from './components/WelcomeTour';
import {EchoTunnel} from './components/EchoTunnel';
import {FriendRoomInbox} from './components/FriendRoomInbox';
import {InviteDialog} from './components/InviteDialog';
import {P2PEntrySettings} from './components/P2PEntrySettings';
import {P2PLinePicker,useP2PCheck,type P2PCheckInput,type P2PCheckResult,type P2PEntries,type P2POrigin,type P2PTransport} from './components/P2PLines';
import {ChatMessage} from './components/ChatMessage';
import {acquireCamera,listCameras,stopCameraStream} from '../lib/camera-devices.mjs';
import {MediaWall,type MediaTile} from './components/MediaWall';
import {MemberPanel,MemberFingerprint} from './components/MemberPanel';
import {SecurityPanel} from './components/SecurityPanel';
import {BookmarkPlus} from 'lucide-react';
import {SavedChannels} from './components/SavedChannels';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Video,VideoOff,Paperclip,Image as ImageIcon,FolderOpen,Clock,Download,ChevronUp,AudioLines,Headphones,Plus,ArrowLeft,ArrowRight,Hash,ChevronDown,Settings,LogOut,Mic,MicOff,MonitorUp,Monitor,MessageCircle,Clapperboard,Users,Link as LinkIcon,Copy,X,Volume2,VolumeX,Send,Smile,Check,ArrowUpRight,Radio,Play,Expand,HelpCircle,ShieldCheck,Home,Signal,Music2,Pause,RotateCcw,Trash2,MoreHorizontal,UserPlus,Info,Compass} from 'lucide-react';
import {RoomRTC,type RemoteMedia} from '../lib/rtc';
import {HostRelayRTC} from '../lib/relay.mjs';
import {HybridRTC} from '../lib/hybrid.mjs';
import {nativeMusic,tabMusic,nativeShareAudio,nativeDesktopAudio} from '../lib/music.mjs';
import {acquireMicrophone,updateMicrophoneGain,updateMicrophoneNoise,listAudioDevices,setOutput} from '../lib/audio-devices.mjs';
import {MediaFrame} from './components/MediaFrame';
import {UpdatePanel} from './components/UpdatePanel';
import {MainConnectionSettings} from './components/MainConnectionSettings';
import {AvatarEditor} from './components/AvatarEditor';
import {AccountProfile} from './components/AccountProfile';
import {browserTabShare} from '../lib/share-capture.mjs';
import {FriendsPanel} from './components/FriendsPanel';
import {RobotPanel} from './components/RobotPanel';
import {ApplicationIcon} from './components/ApplicationIcon';
import {ShareDialog} from './components/ShareDialog';
import {DevicePopover} from './components/DevicePopover';
import {fileQuotaFromForm,requireUploadRate} from '../lib/channel-storage.mjs';
import {Attachments,FileBrowser,HistoryBrowser} from './components/ChatAttachments';
import {AttachmentViewer} from './components/AttachmentViewer';
import {attachmentDesktop,DownloadAttachment,openAttachmentWindow} from './components/AttachmentDownload';
import {StorageSettings} from './components/StorageSettings';
import {ColorThemeSettings} from './components/ColorThemeSettings';
import {useColorTheme} from '../hooks/use-color-theme';
import {type ChannelFile,uploadFile,fileApi,isChatImage,searchMentionMembers,sendChannelChat,type ChatImageAttempt} from '../lib/client-files';
type User={id:string,localId?:string,name:string,email:string,avatar?:string,accountMode?:'online'|'offline',onlineVerified?:boolean};
type Room={_local?:boolean,unread?:number,noticeSounds?:boolean,profileResolved?:boolean,avatar?:string,rawTopic?:string,profileID?:string,info_revision?:number,media_locks?:number,media_revision?:number,member_role?:string,max_members:number,id:string,name:string,topic:string,code:string,owner:string,online?:number,memberCount?:number,status?:string,network_mode?:string,p2pLineId?:string,hostMapping?:RoomMapping,localAvailability?:ChannelAvailability};
type RoomMove={id:string,group:string,name:string,actor:string};
type Peer={id:string,user_id:string,name:string,avatar?:string,mic:number,sharing:number,watching?:number,camera?:number,music?:number,music_source?:string,latency?:number|null,role?:string,deaf?:number,media_locks?:number,media_revision?:number,identity_key?:string};
type Message={id:number,name:string,avatar?:string,user_id:string,data:{text:string,attachments?:ChannelFile[],recalled?:boolean,recalledAt?:number},created:number};
type Watch={sequence?:number,buffering?:boolean,command?:{id:string,kind:string},owner?:string,owner_name?:string,sourceId?:string,session?:string,sources?:{quality:string,url:string}[],url:string,title:string,seconds:number,playing:boolean,changed:number,revision:string,controller?:string,controller_name?:string,provider?:'bilibili',startsAt?:number};
type DesktopView={workspace:WorkspaceView,channel:string,local:boolean,group:string,tab:'voice'|'watch',pane:'chat'|'members'|'groups'|'closed',side:GroupTarget,friend:string,directory:'friends'|'channels'};
declare global {interface Window {tongpinWeb?:boolean;tongpinWebDownload?:boolean;tongpin?:{p2pEntryInfo:()=>Promise<P2PEntries>,p2pOpenOrigin:(data:{transport:P2PTransport,origin?:P2POrigin})=>Promise<{port:number}>,p2pCheck:(data:P2PCheckInput)=>Promise<P2PCheckResult>,p2pSelectLine:(data:{room:string,lineId:string})=>Promise<{lineId:string}>,p2pEntryConfigure:(entries:unknown)=>Promise<P2PEntries>,info:()=>Promise<any>,claimWelcomeTour?:(data:{page:TourPage,visited:TourPage[]})=>Promise<{show:boolean}>,securityInfo:()=>Promise<any>,savedList:(data?:{refresh?:boolean})=>Promise<any>,savedSave:(data:any)=>Promise<any>,savedUpdate:(data:any)=>Promise<any>,savedRemove:(data:any)=>Promise<any>,savedConnect:(data:any)=>Promise<any>,savedMembership?:(data:any)=>Promise<any>,storageInfo:()=>Promise<any>,storageChoose:()=>Promise<any>,storageConfigure:(data:{base:string})=>Promise<any>,attachmentStorage?:(data:{action?:'list'|'choose'|'reset'|'open',room?:string,file?:string})=>Promise<any>,restart:()=>Promise<any>,shareAudioStatus?:()=>Promise<any>,desktopAudioStart:()=>Promise<any>,shareAudioSources:()=>Promise<any>,audioConfigure?:(data:any)=>Promise<any>,shareAudioStart:(data:any)=>Promise<any>,tabCaptureStart:(data:any)=>Promise<any>,tabCaptureStop:(data:any)=>Promise<any>,systemAudioStart:()=>Promise<any>,systemAudioStop:(data:{ticket:string})=>Promise<any>,windowBehavior:(data?:{action:string})=>Promise<any>,rememberLogin:(data:{enabled:boolean})=>Promise<any>,configure:(data:any)=>Promise<any>,ports:(data:any)=>Promise<any>,detectIP:()=>Promise<any>,invite:(code:string,scope?:string,address?:string,lineId?:string)=>Promise<any>,diagnose:(value?:string|{room:string})=>Promise<any>,connect:(value:string)=>Promise<any>,local:()=>Promise<any>,stop:()=>Promise<any>,start:()=>Promise<any>,musicSources:()=>Promise<any>,musicStart:(s:any)=>Promise<any>,musicStop:(data?:any)=>Promise<any>,emoji:()=>Promise<any>,updateStatus:()=>Promise<any>,updateCheck:()=>Promise<any>,updateConfigure:(value:string)=>Promise<any>,updateDownload:()=>Promise<any>,updateInstall:()=>Promise<any>,nativePicker?:boolean,sources?:()=>Promise<any[]>,selectSource?:(data:any)=>Promise<any>}}}
const palettes=['mint','lavender','peach','blue','yellow','pink'];
async function api(path:string,data?:unknown){const request=()=>fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});let r:Response;try{r=await request()}catch(error){if(data!==undefined)throw error;await new Promise(resolve=>setTimeout(resolve,250));r=await request()}const result:any=await r.json();if(!r.ok)throw Object.assign(new Error(lt(result.error)||lt("请求失败")),{code:result.code,status:r.status});return result}
function Avatar({name,color='mint',large=false,src}:{name:string,color?:string,large?:boolean,src?:string}){return <span className={'avatar '+color+(large?' large':'')}>{src?<img src={src} alt={name+lt("的头像")}/>:name.slice(0,1).toUpperCase()}</span>}
function StreamVideo({stream,local=false,label}:{stream:MediaStream,local?:boolean,label?:string}){const ref=useRef<HTMLVideoElement>(null);useEffect(()=>{if(ref.current){ref.current.srcObject=stream;ref.current.play().catch(()=>{})}return()=>{if(ref.current)ref.current.srcObject=null}},[stream]);return <video ref={ref} autoPlay playsInline muted className="screen-video" aria-label={label||(local?lt("我的共享画面"):lt("对方共享画面"))}/>}
function RemoteAudio({stream,muted,onBlocked,volume=1,boost=1,output='',peer='',kind='voice'}:{stream:MediaStream,muted:boolean,onBlocked:()=>void,volume?:number,boost?:number,output?:string,peer?:string,kind?:string}){
 const ref=useRef<HTMLAudioElement>(null);
 const night=useRef<ReturnType<typeof openNightVoice>|null>(null);
 const boosting=boost>1;
 useEffect(()=>{
  const audio=ref.current;
  if(!audio)return;
  let graph:ReturnType<typeof openNightVoice>|undefined;
  if(boosting){
   try{graph=openNightVoice(stream);night.current=graph;graph.setGain(boost);}catch{}
  }
  const source=()=>graph?.context.state==='running'?graph.stream:stream;
  function play(){
   if(audio!.srcObject!==source())audio!.srcObject=source();
   void audio!.play().catch(error=>{if(error.name==='NotAllowedError')onBlocked()});
  }
  graph?.context.addEventListener('statechange',play);
  if(graph)void graph.context.resume().catch(()=>{});
  play();
  return ()=>{
   graph?.context.removeEventListener('statechange',play);
   graph?.close();
   night.current=null;
  };
 },[stream,boosting]);
 useEffect(()=>night.current?.setGain(boost),[boost]);
 useEffect(()=>{if(ref.current)ref.current.volume=Math.max(0,Math.min(1,Number.isFinite(volume)?volume:1))},[volume]);
 useEffect(()=>{if(ref.current)void setOutput(ref.current,output).catch(onBlocked)},[output]);
 return <audio ref={ref} autoPlay muted={muted} data-remote-audio data-peer={peer} data-kind={kind}/>;
}
export default function App(){
 useLanguage();
 const chrome=useDesktopChrome(),activity=useDesktopActivity(chrome.available);
 const weather=useDesktopWeather(chrome.available,chrome.companionVisible);
 const captionShortcuts=useDesktopShortcuts(chrome.available);
 const [tourPage,setTourPage]=useState<TourPage|null>(null),[echoOpen,setEchoOpen]=useState(false);
 const logoClicks=useRef({count:0,at:0}),seenTours=useRef(new Set<TourPage>());
 const tourClaims=useRef(new Map<TourPage,Promise<{show:boolean}>>());
 const closeTour=()=>{
  if(tourPage){
   seenTours.current.add(tourPage);
   try{localStorage.setItem(tourPageKey(tourPage),'1')}catch{}
   if(!tourClaims.current.has(tourPage))void window.tongpin?.claimWelcomeTour?.({page:tourPage,visited:[tourPage]}).catch(()=>{});
  }
  setTourPage(null);
 };
 function logoClick(){
  const at=Date.now(),count=at-logoClicks.current.at>1600?1:logoClicks.current.count+1;
  logoClicks.current={count:count===4?0:count,at};
  if(count===4){setModal('');setEchoOpen(true)}
 }
 const [watchPreparing,setWatchPreparing]=useState<''|'resolve'|'start'>('');const [watchParseError,setWatchParseError]=useState('');const watchPreparation=useRef<{id:string,starting:boolean}|null>(null);
 const watchFailures=useRef(new Set<string>());const [watchReload,setWatchReload]=useState(0);
 const [pendingAction,setPendingAction]=useState(''),[joiningRoom,setJoiningRoom]=useState('');
 const [joiningGroup,setJoiningGroup]=useState<string|null>(null);
 const roomConfig=useRef<{room:string;value:Record<string,any>}|null>(null);
 const [chatFriend,setChatFriend]=useState<any>(null),[friendChatOpen,setFriendChatOpen]=useState(false);
 const [floatingFriendChat,setFloatingFriendChat]=useState(false),[friendDirectory,setFriendDirectory]=useState<'friends'|'channels'>('friends');
 const [workspace,setWorkspace]=useState<WorkspaceView>('home');
 const [voiceGroup,setVoiceGroup]=useState(''),[groupSupported,setGroupSupported]=useState(false);
 const [mentionAllSupported,setMentionAllSupported]=useState(false);
 const lastRoomMove=useRef('');
 const [draggedMember,setDraggedMember]=useState<RosterMember|null>(null);
 const [sidePane,setSidePane]=useState<'chat'|'members'|'groups'|'closed'>('closed');
 const paneBeforeGroups=useRef<'chat'|'members'|'closed'>('closed');
 const [sideGroup,setSideGroup]=useState<GroupTarget>({kind:'text',id:''});
 const [messageLocation,setMessageLocation]=useState<MessageLocation>();
 const [inboxLegacyRows,setInboxLegacyRows]=useState<Message[]|null>(null);
 const jumpRequest=useRef(0),activeJump=useRef(0);
 const [announcementQuote,setAnnouncementQuote]=useState<(AnnouncementLink&{room:string,title:string})|null>(null);
 const [roomWatching,setRoomWatching]=useState<number|null>(null);
 const [callAudio,setCallAudio]=useState(false);const callAudioRef=useRef(false);
 const voiceGroupRef=useRef(''),modernRef=useRef(false);
 const openFriendChat=(friend:any,floating=false)=>{setChatFriend(friend);setFriendChatOpen(true);setFloatingFriendChat(floating);if(modernRef.current&&!floating){setFriendDirectory('friends');setWorkspace('friends')}setModal('')};
 const [user,setUserState]=useState<User|null>(null),[rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState<Room|null>(null),[peers,setPeers]=useState<Peer[]>([]),[messages,setMessages]=useState<Message[]>([]),[text,setText]=useState('');
 const currentUser=useRef<User|null>(null);
 function setUser(value:User|null|((previous:User|null)=>User|null)){
  const next=typeof value==='function'?value(currentUser.current):value;
  const localId=(value:User|null)=>(value as (User&{localId?:string})|null)?.localId||value?.id;
  if(currentUser.current&&localId(currentUser.current)!==localId(next))attachmentDesktop('close-viewers');
  currentUser.current=next;setUserState(next);
 }
 const focusTracker=useRef(new MusicFocus()),musicFocusRef=useRef(''),musicStamp=useRef(0);
 const [musicFocus,setMusicFocus]=useState('');
 const [reply,setReply]=useState<Message|null>(null);
 const [settingsTab,setSettingsTab]=useState('general');
 const [friends,setFriends]=useState<any>(null);const requestedRooms=useRef(new Set<string>()),friendJoining=useRef(false);
 useEffect(()=>{const approved=friends?.roomRequests?.find((r:any)=>r.status==='accepted'&&r.kind==='request'&&r.direction==='outgoing'&&requestedRooms.current.has(r.id));if(!approved||friendJoining.current||roomRef.current)return;requestedRooms.current.delete(approved.id);run(()=>joinApprovedFriend(approved.id))},[friends]);
 const [homeRooms,setHomeRooms]=useState<Room[]>([]),[homeUser,setHomeUser]=useState('');const roomListEpoch=useRef(0);
 const switchingSaved=useRef(false);
 const [homeHost,setHomeHost]=useState<ChannelAvailability>(),[homeP2P,setHomeP2P]=useState<ChannelAvailability>(),[remoteHost,setRemoteHost]=useState<{address:string,availability:ChannelAvailability}>();
 function ownsSidebarRoom(r:Room){return r.owner===(r._local?homeUser||user?.localId||user?.id:user?.id)}
 function isCurrentRoom(r:Room){return room?.id===r.id&&(!r._local||network?.mode!=='guest')}
 async function enterSidebarRoom(r:Room){
  if(switchingSaved.current)return;
  const saved=modernRef.current&&!r._local&&!isCurrentRoom(r)?savedWorkspace.find(channel=>channel.code===r.code):null;
  if(saved){await enterSavedChannel(saved.id);return}
  if(!r._local||network?.mode!=='guest'){await enter(r);return}
  await leave(false,true);
  roomListEpoch.current++;
  setNetwork(await window.tongpin!.local());
  const current=await api('auth/me');setUser(current.user);
  try{await enter(r)}finally{void reloadRooms().catch(()=>{})}
 }
 async function saveSidebarRoom(r:Room){await window.tongpin?.savedSave({code:r.code,name:r.name,scope:r.network_mode==='lan'?'lan':'public',local:!!r._local} as any);window.dispatchEvent(new Event('tongpin-saved-changed'));notify(lt('频道已保存，可以在左边添加备注'))}
 const [modal,setModal]=useState(''),[authMode,setAuthMode]=useState('login'),[busy,setBusy]=useState(false),[toast,setToast]=useState(''),[tab,setTab]=useState('voice'),[mic,setMic]=useState(false),[deaf,setDeaf]=useState(false),[screen,setScreen]=useState<MediaStream|null>(null),[remotes,setRemotes]=useState<Record<string,RemoteMedia>>({}),[watch,setWatch]=useState<Watch|null>(null),[latency,setLatency]=useState<number|null>(null),[connection,setConnection]=useState(lt("准备好与朋友连接")),[chatOpen,setChatOpen]=useState(true),[audioBlocked,setAudioBlocked]=useState(false),[startupAccount,setStartupAccount]=useState<'loading'|'ready'|'failed'>('loading'),[videoError,setVideoError]=useState(false);
 const editingCaption=modal==='settings'&&settingsTab==='caption';
 const companionSkin=useCompanionSkin(chrome.companionVisible||chrome.available&&(captionShortcuts.layout.pet.position!=='off'||modal==='settings'&&settingsTab==='companion'||editingCaption));
 const showSkinSetting=useRef(false);
 useEffect(()=>{
  if(!showSkinSetting.current||chrome.companion||modal!=='settings'||settingsTab!=='companion')return;
  const frame=requestAnimationFrame(()=>{
   showSkinSetting.current=false;
   const section=document.getElementById('desktop-skin-setting');
   section?.scrollIntoView({block:'nearest'});
   section?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[chrome.companion,modal,settingsTab]);
 const watchPresenceSend=useRef<Promise<unknown>>(Promise.resolve());
 const [newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[closeAction,setCloseAction]=useState('ask'),[lastRoomId,setLastRoomId]=useState('');
 const [channelDialogTabs,setChannelDialogTabs]=useState(false),[newTcpPort,setNewTcpPort]=useState(''),[newExternalPort,setNewExternalPort]=useState(''),[newUDPPort,setNewUDPPort]=useState(''),[newExternalUDPPort,setNewExternalUDPPort]=useState(''),[networkRoomMapping,setNetworkRoomMapping]=useState<(RoomMapping&{room:string})|null>(null);
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[roomName,setRoomName]=useState(''),[topic,setTopic]=useState(''),[maxMembers,setMaxMembers]=useState('6'),[code,setCode]=useState(''),[videoUrl,setVideoUrl]=useState(''),[videoTitle,setVideoTitle]=useState(''),[quality,setQuality]=useState('1080'),[turn,setTurn]=useState(''),[hasTurn,setHasTurn]=useState(false);
 const capturePicker=useCaptureSourcePicker();
 const [web,setWeb]=useState(false),[desktop,setDesktop]=useState(false),[network,setNetwork]=useState<any>(null),[publicAddress,setPublicAddress]=useState(''),[externalPort,setExternalPort]=useState('3781'),[shareKind,setShareKind]=useState('application'),[shareSound,setShareSound]=useState(true),[shareApp,setShareApp]=useState(''),[shareApps,setShareApps]=useState<any[]>([]),[shareAppsSupported,setShareAppsSupported]=useState(true),[shareAppsLoading,setShareAppsLoading]=useState(false),[shareAppsError,setShareAppsError]=useState(''),[blockedApps,setBlockedApps]=useState<{key:string,name:string}[]>([]),[audioSaving,setAudioSaving]=useState(false),[shareBrowser,setShareBrowser]=useState('edge'),[shareBusy,setShareBusy]=useState(false),[shareCheck,setShareCheck]=useState<any>(null),[shareChecking,setShareChecking]=useState(false),[shareCheckError,setShareCheckError]=useState('');const shareCheckRequest=useRef(0),musicAbort=useRef<AbortController|null>(null);
 const sidebarRooms=desktop?[...homeRooms,...(network?.mode==='guest'?rooms.map(r=>({...r,_local:false})):[])]:rooms;
 const modern=desktop&&!!window.tongpin?.savedMembership;modernRef.current=modern;
 const textOnly=modern&&voiceGroup===TEXT_ONLY_GROUP;
 const watchVisible=tab==='watch'&&(!modern||workspace==='channels'||workspace==='home'&&!room);
 useEffect(()=>{if(!room)return;const id=room.id,peer=peerRef.current,viewing=watchVisible&&!!watch?.url;const send=(watching:boolean)=>{watchPresenceSend.current=watchPresenceSend.current.catch(()=>{}).then(()=>api('room/watch-presence',{room:id,peer,watching})).catch(()=>{})};send(viewing);return()=>{if(viewing)send(false)}},[room?.id,watchVisible,!!watch?.url,voiceGroup]);
 const account=user?.localId||user?.id||'';
 const desktopInbox=useDesktopInbox(account,chrome.available);
 const channelAudio=useChannelAudio(account),micOpening=useRef<symbol|null>(null),micIntent=useRef(0);
 const [localMicStream,setLocalMicStream]=useState<MediaStream|null>(null);
 const preferences=useWorkspacePreferences(modern?account:'');
 const mutedChannels=useRef(preferences.muted);mutedChannels.current=preferences.muted;
 const channelGroups=useChannelGroups(modern&&groupSupported?room?.id||'':'',values=>api(values?'room/groups':'room/groups?'+new URLSearchParams({room:room!.id}),values?{room:room!.id,...values}:undefined));
 const muteRoom=!!(room&&preferences.muted[workspaceKey(room.code,room.id)]);
 const [fileGroup,setFileGroup]=useState('');
 const [savedWorkspace,setSavedWorkspace]=useState<any[]>([]),[workspaceRefreshing,setWorkspaceRefreshing]=useState(false);
 const savedEpoch=useRef(0),savedRequest=useRef(false);
 const [savedEdit,setSavedEdit]=useState<{row:any,note:string,invite:string}|null>(null);
 const [membershipExit,setMembershipExit]=useState<{name:string,confirm:()=>Promise<void>}|null>(null);
 
 const [fileQuotaAmount,setFileQuotaAmount]=useState('2'),[fileQuotaUnit,setFileQuotaUnit]=useState('GB'),[newUploadRate,setNewUploadRate]=useState('512'),[newFileOrigin,setNewFileOrigin]=useState<'host'|'sender'|'archive'>('sender'),[newUploadDirectory,setNewUploadDirectory]=useState(''),[newArchiveCode,setNewArchiveCode]=useState('');
 const [hostPort,setHostPort]=useState('3781'),[mappedPort,setMappedPort]=useState('3781'),[samePort,setSamePort]=useState(true),[portError,setPortError]=useState(''),[portStatus,setPortStatus]=useState('');
 const [networkMode,setNetworkMode]=useState<'lan'|'portmap'|'p2p'>('lan'),[managed,setManaged]=useState<Room|null>(null),[music,setMusic]=useState(''),[musicKind,setMusicKind]=useState('app'),[musicBrowser,setMusicBrowser]=useState('edge'),[musicSources,setMusicSources]=useState<any[]>([]),[musicSupported,setMusicSupported]=useState(true);
 const {musicVolume,micVolume,receiveVolume,noiseLevel}=channelAudio.settings;
 const [messageRecallSupported,setMessageRecallSupported]=useState(false),[profileName,setProfileName]=useState('');
 const [ownLocks,setOwnLocks]=useState(0),[secureControls,setSecureControls]=useState(false),[editName,setEditName]=useState(''),[editTopic,setEditTopic]=useState(''),[editCapacity,setEditCapacity]=useState('6'),[roomCapacityEditable,setRoomCapacityEditable]=useState(false);const ownPolicy=useRef({room:'',locks:0,revision:-1}),policyCache=useRef(new Map<string,{locks:number,revision:number}>()),peersRef=useRef<Peer[]>([]),deafRef=useRef(false);
 function changeMicVolume(value:number){channelAudio.change({micVolume:value});if(micStream.current)updateMicrophoneGain(micStream.current,value)}
 function changeReceiveVolume(value:number){channelAudio.change({receiveVolume:value})}
 async function changeNoise(value:string){channelAudio.change({noiseLevel:value},true);if(micStream.current)await updateMicrophoneNoise(micStream.current,value);notify(lt("降噪强度已更新"))}
 const [deviceMenu,setDeviceMenu]=useState(''),[audioDevices,setAudioDevices]=useState<{inputs:MediaDeviceInfo[],outputs:MediaDeviceInfo[]}>({inputs:[],outputs:[]}),[cameraDevice,setCameraDevice]=useState(''),[cameraDevices,setCameraDevices]=useState<MediaDeviceInfo[]>([]),[inputDevice,setInputDevice]=useState(''),[outputDevice,setOutputDevice]=useState(''),[watchQuality,setWatchQuality]=useState('original'),[watchSources,setWatchSources]=useState<Record<string,string>>({});const composerRef=useRef<HTMLTextAreaElement>(null);const deviceAnchors=useRef<Record<string,HTMLButtonElement|null>>({});const historyCutoffs=useRef(new Map<string,number>());
 const noticeOptions=useRef<any>({});noticeOptions.current={deaf:deaf||!!(ownLocks&2),volume:receiveVolume,output:outputDevice};
 const channelSounds=useRef<ChannelSounds|null>(null);if(!channelSounds.current)channelSounds.current=new ChannelSounds(()=>{const current=roomRef.current,normalized=current&&cleanRoom(current);return{...noticeOptions.current,enabled:!!current&&current.noticeSounds!==false&&(!normalized?.profileID||!!current.profileResolved)}});
 useEffect(()=>()=>channelSounds.current?.dispose(),[]);
 useEffect(()=>{if(deaf||ownLocks&2||receiveVolume===0||room?.noticeSounds===false)channelSounds.current?.silence()},[deaf,ownLocks,receiveVolume,room?.noticeSounds]);
 useEffect(()=>{if(modal)setDeviceMenu('');if(modal!=='share'&&shareAbort.current)cancelShareStart()},[modal]);
 async function refreshDevices(permission=false){if(permission&&!micStream.current){const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(t=>t.stop())}setAudioDevices(await listAudioDevices())}
 async function chooseInput(value:string){
  const attempt=generation.current,previous=micStream.current;
  if(previous){
   const initial=channelAudio.current(),acquired=await acquireMicrophone(value,initial.noiseLevel,initial.micVolume);
   if(attempt!==generation.current||micStream.current!==previous||blocked(1)){acquired.getTracks().forEach(t=>t.stop());return}
   installMicrophone(acquired);
   try{await syncMedia()}finally{previous.getTracks().forEach(t=>t.stop())}
  }
  setInputDevice(value);localStorage.setItem('tp_input_device',value);notify(lt("麦克风设备已切换"));
 }
 async function chooseOutput(value:string){const probe=document.createElement('audio');try{await setOutput(probe,value)}catch(error){const picker=(navigator.mediaDevices as any).selectAudioOutput;if((error as DOMException).name!=='NotAllowedError'||!picker)throw error;const permitted=await picker.call(navigator.mediaDevices,{deviceId:value});value=permitted.deviceId;await setOutput(probe,value)}const elements=[...document.querySelectorAll<HTMLMediaElement>('audio[data-remote-audio],.player video')];await Promise.all(elements.map(el=>setOutput(el,value)));setOutputDevice(value);localStorage.setItem('tp_output_device',value);notify(lt("耳机 / 扬声器设备已切换"))}
 async function changeQuality(value:string){const track=screenRef.current?.getVideoTracks()[0];if(track)await track.applyConstraints({width:{ideal:Number(value)*16/9,max:Number(value)*16/9},height:{ideal:Number(value),max:Number(value)},frameRate:{ideal:30,max:30}});setQuality(value);localStorage.setItem('tp_quality',value);if(rtc.current instanceof HostRelayRTC)await rtc.current.setQuality(value)}
 async function openEmoji(){composerRef.current?.focus();if(window.tongpin)await window.tongpin.emoji();else notify(lt("Windows 按 Win + . 打开系统表情面板"))}
 useEffect(()=>{setInputDevice(localStorage.getItem('tp_input_device')||'');setOutputDevice(localStorage.getItem('tp_output_device')||'');setCameraDevice(localStorage.getItem('tp_camera_device')||'');const refresh=()=>{void refreshDevices().catch(()=>{});void refreshCameras().catch(()=>{})};navigator.mediaDevices?.addEventListener('devicechange',refresh);refresh();return()=>navigator.mediaDevices?.removeEventListener('devicechange',refresh)},[]);
 useEffect(()=>{const v=videoRef.current;if(v)void setOutput(v,outputDevice).catch(e=>notify(e.message))},[outputDevice,watch?.url,watchQuality,tab]);
 const [camera,setCamera]=useState<MediaStream|null>(null),[cameraBusy,setCameraBusy]=useState(false),[focusedCamera,setFocusedCamera]=useState(''),[upload,setUpload]=useState<{name:string,percent:number}|null>(null),[previewFile,setPreviewFile]=useState<ChannelFile|null>(null),[fileContext,setFileContext]=useState<{file:ChannelFile,x:number,y:number}|null>(null);const shareAttempt=useRef(0),shareAbort=useRef<AbortController|null>(null),shareSourcesRequest=useRef(0);const cameraAttempt=useRef(0),cameraRef=useRef<MediaStream|null>(null),screenAudioCapture=useRef<any>(null),fileInput=useRef<HTMLInputElement>(null),imageInput=useRef<HTMLInputElement>(null),uploadAbort=useRef<AbortController|null>(null);
 const findChannelMembers=useCallback((query:string,signal:AbortSignal)=>{
  const channel=roomRef.current;
  return channel?searchMentionMembers(channel.id,'',query,signal):Promise.resolve([]);
 },[]);
 const legacyImageDraft=useChatImageDraft((room?.id||'')+':'+(user?.id||''),message=>notify(message));
 const legacyImageDelivery=useRef<ChatImageAttempt|null>(null);
 function selectChatFiles(list:FileList|null){
  const items=Array.from(list||[]);
  legacyImageDraft.add(items.filter(isChatImage));
  const files=items.filter(file=>!isChatImage(file));
  if(files.length)void sendFiles(files);
  composerRef.current?.focus();
 }
 async function sendLegacyChat(text:string,images:File[]){
  const current=roomRef.current;
  if(!current)throw Error(lt('请先加入频道'));
  const message={room:current.id,peer:peerRef.current,text};
  if(!images.length){await api('room/message',message);return}
  if(uploadAbort.current)throw Error(lt('请等待当前文件上传完成'));
  const controller=new AbortController();uploadAbort.current=controller;
  try{
   await sendChannelChat(message,images,legacyImageDelivery,(file,percent)=>setUpload({name:file.name,percent}),controller.signal);
   legacyImageDelivery.current=null;
  }finally{if(uploadAbort.current===controller){uploadAbort.current=null;setUpload(null)}}
 }
 const [previewGallery,setPreviewGallery]=useState<ChannelFile[]>([]);
 const attachmentMessages=useRef(messages);attachmentMessages.current=messages;
 const preview=useCallback((file:ChannelFile,gallery?:ChannelFile[])=>{
  const items=gallery||attachmentMessages.current.flatMap(row=>row.data.attachments||[]);
  if(openAttachmentWindow(file,items))return;
  setPreviewGallery(items);setPreviewFile(file);setModal('imageView');
 },[]);
 const fileMenu=useCallback((file:ChannelFile,event:any)=>{event.preventDefault();event.stopPropagation();setFileContext({file,x:Math.max(8,Math.min(event.clientX,window.innerWidth-240)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-310))})},[]);
 function updateFile(file:ChannelFile){setPreviewGallery(list=>list.map(old=>old.id===file.id?file:old));setPreviewFile(current=>current?.id===file.id?file:current);setFileContext(current=>current?.file.id===file.id?{...current,file}:current);setMessages(list=>list.map(message=>message.data.attachments?{...message,data:{...message.data,attachments:message.data.attachments.map(old=>old.id===file.id?file:old)}}:message));window.dispatchEvent(new CustomEvent('tongpin-file-update',{detail:file}))}
 async function changeRetention(file:ChannelFile){const value=await fileApi('files/retention',{id:file.id,permanent:!file.permanent});updateFile(value.file);setFileContext(null);notify(value.file.permanent?lt("文件已转为永久保存"):lt("文件将在七天后清理"))}
 async function removeFile(file:ChannelFile,recall=false){const result=await fileApi(recall?'files/recall':'files/delete',{id:file.id});updateFile(result.file);setFileContext(null);notify(recall?lt("文件已撤回，已下载的副本无法收回"):lt("文件已删除，聊天中保留删除标记"))}
 async function sendFiles(selected:FileList|File[]|null){const list=Array.from(selected||[]);if(!list.length||!roomRef.current)return;if(uploadAbort.current){notify(lt("请等待当前文件上传完成"));return}const id=roomRef.current.id,attempt=generation.current,controller=new AbortController();uploadAbort.current=controller;try{for(const file of list){if(controller.signal.aborted)break;setUpload({name:file.name,percent:0});const result=await uploadFile(id,file,percent=>setUpload({name:file.name,percent}),controller.signal);if(attempt===generation.current&&roomRef.current?.id===id)setMessages(messages=>messages.some(m=>m.id===result.message.id)?messages:[...messages.slice(-199),result.message])}if(!controller.signal.aborted)notify(lt("文件已发送，默认保存七天，可右键改为永久"))}catch(e){if((e as Error).name!=='AbortError')notify((e as Error).message)}finally{if(uploadAbort.current===controller)uploadAbort.current=null;setUpload(null);if(fileInput.current)fileInput.current.value='';if(imageInput.current)imageInput.current.value=''}}
 async function refreshCameras(permission=false){if(permission&&!cameraRef.current){if(blocked(4))throw Error(lt("管理员已关闭你的摄像头"));const probe=await acquireCamera(cameraDevice);stopCameraStream(probe)}setCameraDevices(await listCameras())}
 function bindCamera(stream:MediaStream){const track=stream.getVideoTracks()[0];track.contentHint='motion';track.onended=()=>{if(cameraRef.current===stream)run(stopCamera)}}
 async function chooseCamera(value:string){const previous=cameraRef.current;if(!previous){setCameraDevice(value);localStorage.setItem('tp_camera_device',value);return}const attempt=++cameraAttempt.current,roomGeneration=generation.current;setCameraBusy(true);let acquired:MediaStream|null=null;try{acquired=await acquireCamera(value);if(attempt!==cameraAttempt.current||roomGeneration!==generation.current||cameraRef.current!==previous||!roomRef.current||blocked(4)){stopCameraStream(acquired);return}bindCamera(acquired);cameraRef.current=acquired;setCamera(acquired);try{await syncMedia()}catch(error){if(cameraRef.current===acquired){cameraRef.current=previous;setCamera(previous);await syncMedia().catch(()=>{})}stopCameraStream(acquired);throw error}stopCameraStream(previous);setCameraDevice(value);localStorage.setItem('tp_camera_device',value);await mediaState();await refreshCameras();notify(lt("摄像头已切换，原设备已释放"))}finally{if(attempt===cameraAttempt.current)setCameraBusy(false)}}
 async function stopCamera(){cameraAttempt.current++;setCameraBusy(false);const current=cameraRef.current;cameraRef.current=null;stopCameraStream(current);setCamera(null);await syncMedia();await mediaState()}
 async function toggleCamera(){if(cameraRef.current){await stopCamera();return}if(blocked(4)){notify(lt("管理员已关闭你的摄像头"));return}if(!roomRef.current){open('create');return}setCameraBusy(true);const attempt=generation.current,lease=++cameraAttempt.current;try{const stream=await acquireCamera(cameraDevice);if(attempt!==generation.current||lease!==cameraAttempt.current||!roomRef.current||blocked(4)){stopCameraStream(stream);return}cameraRef.current=stream;setCamera(stream);bindCamera(stream);await syncMedia();await mediaState();await refreshCameras();notify(lt("摄像头已开启，本人预览不会播放声音"))}catch(e){if(attempt===generation.current&&lease===cameraAttempt.current){const failed=cameraRef.current;cameraRef.current=null;stopCameraStream(failed);setCamera(null);await syncMedia().catch(()=>{});await mediaState().catch(()=>{})}if((e as Error).name==='NotAllowedError')notify(lt("摄像头权限未允许，请在系统或窗口权限中开启"));else throw e}finally{if(lease===cameraAttempt.current)setCameraBusy(false)}}
 useEffect(()=>{if(!fileContext)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setFileContext(null)}};window.addEventListener('keydown',close,true);return()=>window.removeEventListener('keydown',close,true)},[fileContext]);
 const musicCapture=useRef<any>(null),musicStream=useRef<MediaStream|null>(null),musicName=useRef(''),musicGeneration=useRef(0);
 const peerRef=useRef(''),cursor=useRef(0),rtc=useRef<RoomRTC|HostRelayRTC|null>(null),micStream=useRef<MediaStream|null>(null),screenRef=useRef<MediaStream|null>(null),roomRef=useRef<Room|null>(null),micRef=useRef(false),pending=useRef(''),videoRef=useRef<HTMLVideoElement>(null),applying=useRef(0),lastRevision=useRef(''),watchLocalControl=useRef(false),watchBuffering=useRef(false),watchControlCapability=useRef(''),watchLocalSwitch=useRef(false),clockOffset=useRef(0),bottom=useRef<HTMLDivElement>(null),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null),watchRef=useRef<Watch|null>(null);
 const watchAudio=useWatchAudio(videoRef,receiveVolume,deaf||callAudio||!!(ownLocks&2),(watch?.session||watch?.url||'')+':'+watchReload,tab==='watch',channelAudio.settings,channelAudio.change);
 const generation=useRef(0),joining=useRef(false);
 function blocked(bit:number){return!!(ownPolicy.current.locks&bit)}
 function updateRoomInfo(value:Partial<Room>){
  if(!value?.id)return;
  if(value.topic!==undefined&&value.rawTopic===undefined){
   const current=roomRef.current;
   value=value.topic===(current?.rawTopic??current?.topic)?{...value,topic:current?.topic,rawTopic:value.topic}:
    {...cleanRoom(value),avatar:'',noticeSounds:undefined,profileResolved:false};
  }
  const keys=Object.keys(value) as (keyof Room)[];
  const merge=(old:Room|null):Room|null=>old&&old.id===value.id&&Number(value.info_revision||0)>=Number(old.info_revision||0)&&keys.some(key=>old[key]!==value[key])?{...old,...value}:old;
  roomRef.current=merge(roomRef.current);setRoom(merge);
  setRooms(old=>{
   const index=old.findIndex(item=>item.id===value.id);
   if(index<0)return old;
   const updated=merge(old[index]);
   if(!updated||updated===old[index])return old;
   const next=old.slice();next[index]=updated;return next;
  });
 }
 async function applyOwnPolicy(roomID:string,locks:number,revision:number){if(roomRef.current?.id!==roomID||ownPolicy.current.room===roomID&&revision<ownPolicy.current.revision)return;const changed=ownPolicy.current.room!==roomID||ownPolicy.current.locks!==locks;ownPolicy.current={room:roomID,locks,revision};setOwnLocks(locks);if(!changed)return;let stopped=false;if(locks&1){micIntent.current++;clearMicrophone();stopped=true}if(locks&2){deafRef.current=true;setDeaf(true);stopped=true}if(locks&4){cameraAttempt.current++;setCameraBusy(false);cameraRef.current?.getTracks().forEach(track=>{track.onended=null;track.stop()});cameraRef.current=null;setCamera(null);stopped=true}if(locks&8){cancelShareStart();screenAudioCapture.current?.close();screenAudioCapture.current=null;screenRef.current?.getTracks().forEach(track=>{track.onended=null;track.stop()});screenRef.current=null;setScreen(null);stopped=true}if(locks&16){musicAbort.current?.abort();musicAbort.current=null;musicGeneration.current++;musicCapture.current?.close();musicCapture.current=null;musicStream.current=null;musicName.current='';setMusic('');stopped=true}if(stopped){await syncMedia();await mediaState().catch(()=>{})}}
 function receivePeers(people:Peer[],roomID:string){if(roomRef.current?.id!==roomID)return;channelSounds.current?.observe(roomID,people,people.find(p=>p.id===peerRef.current)?.user_id||user?.id||'');const merged=people.map(peer=>{const key=roomID+':'+peer.user_id,previous=policyCache.current.get(key),revision=Number(peer.media_revision||0);if(previous&&revision<previous.revision)return{...peer,media_locks:previous.locks,media_revision:previous.revision};policyCache.current.set(key,{locks:Number(peer.media_locks||0),revision});return peer});const old=peersRef.current,keys:(keyof Peer)[]=['id','user_id','name','avatar','mic','sharing','camera','music','music_source','latency','role','deaf','media_locks','media_revision','identity_key'],same=(a:Peer,b:Peer)=>keys.every(key=>a[key]===b[key]);if(merged.some(peer=>{const prior=old.find(item=>item.id===peer.id);return prior&&(prior.name!==peer.name||prior.avatar!==peer.avatar)}))setMessages(list=>list.map(message=>{const person=merged.find(peer=>peer.user_id===message.user_id);return person&&(message.name!==person.name||message.avatar!==person.avatar)?{...message,name:person.name,avatar:person.avatar}:message}));peersRef.current=merged;setPeers(previous=>previous.length===merged.length&&previous.every((peer,i)=>same(peer,merged[i]))?previous:merged);setMember(previous=>{const next=previous&&merged.find(peer=>peer.id===previous.id);return next&&previous&&!same(previous,next)?next:previous});if(rtc.current instanceof HybridRTC)rtc.current.setPeerPolicies(merged);const mine=merged.find(peer=>peer.id===peerRef.current);if(mine)void applyOwnPolicy(roomID,mine.media_locks||0,mine.media_revision||0).catch(e=>notify(e.message))}
 function receivePolicy(value:any){const current=roomRef.current;if(!current||current.id!==value?.room||!Number.isInteger(value.revision)||!Number.isInteger(value.locks)||value.locks<0||value.locks>31)return;const key=current.id+':'+value.target,previous=policyCache.current.get(key);if(previous&&previous.revision>value.revision)return;policyCache.current.set(key,{locks:value.locks,revision:value.revision});receivePeers(peersRef.current.map(peer=>peer.user_id===value.target?{...peer,media_locks:value.locks,media_revision:value.revision}:peer),current.id)}
 async function moderateChannelUser(target:string,kind:string,locked:boolean){
  const current=roomRef.current;
  if(!current)throw Error(lt('频道不可用'));
  const result=await api('room/moderate',{room:current.id,peer:peerRef.current,target,kind,locked});
  receivePolicy({room:current.id,...result.policy});
  notify(locked?lt("已关闭并限制此设备；成员需在允许后自行开启"):lt("已允许成员自行开启，设备不会自动打开"));
  return Number(result.policy.locks);
 }
 async function moderateMember(kind:string,locked:boolean){
  if(!member)return;
  setBusy(true);try{await moderateChannelUser(member.user_id,kind,locked)}finally{setBusy(false)}
 }
 async function editRoom(e:FormEvent){e.preventDefault();if(!roomRef.current)return;setBusy(true);try{const current=roomRef.current,update=(topic:string)=>api('room/update',{room:current.id,peer:peerRef.current,name:editName,topic,...(roomCapacityEditable?{max_members:Number(editCapacity)}:{})});const changed=current.profileID?await saveRoomProfile({...current,topic:editTopic},current.avatar||'',update):(await update(editTopic)).room;updateRoomInfo(changed);roomRef.current={...current,...changed};setRoom(roomRef.current);setModal('');notify(lt('房间资料和人数上限已更新，邀请码保持有效'))}finally{setBusy(false)}}

 async function toggleDeaf(){if(blocked(2)){notify(lt("管理员已关闭你的房间声音"));return}deafRef.current=!deafRef.current;setDeaf(deafRef.current);await mediaState()}

 const [peerMetrics,setPeerMetrics]=useState<Record<string,{direct:boolean,latency:number|null}>>({}),[connectMode,setConnectMode]=useState('auto'),[lanAddresses,setLanAddresses]=useState<string[]>([]),[lanAddress,setLanAddress]=useState(''),[diagnostic,setDiagnostic]=useState<any>(null),[diagnosing,setDiagnosing]=useState(false);
 const [remember,setRemember]=useState(true),[recoveryInput,setRecoveryInput]=useState(''),[recoveryCode,setRecoveryCode]=useState(''),[member,setMember]=useState<Peer|null>(null);const recoveryNext=useRef('account');
 const roleName=(role?:string)=>role==='robot'?lt("机器人"):role==='owner'?lt("房主"):role==='admin'?lt("管理员"):lt("成员");
 const memberLevel=(id:string,kind:'voice'|'screen')=>{
  const peer=peers.find(peer=>peer.id===id);
  return channelAudio.level(kind,peer?.user_id||id,peer?.identity_key);
 };
 const personalVolume=(id:string)=>memberLevel(id,'voice');
 const sharedVolume=(id:string)=>memberLevel(id,'screen');
 const nightLevel=(person?:{role?:string,user_id:string,identity_key?:string})=>person&&person.role!=='robot'?channelAudio.nightLevel(person.user_id,person.identity_key):undefined;
 const speechVolume=(id:string)=>nightLevel(peers.find(peer=>peer.id===id))??personalVolume(id);
 const speechMax=(id:string)=>nightLevel(peers.find(peer=>peer.id===id))===undefined?100:1000;
 function changeNightMode(enabled:boolean){
  if(!member||member.role==='robot')return;
  const level=enabled?channelAudio.level('voice',member.user_id,member.identity_key):null;
  channelAudio.setNightLevel(member.user_id,level,member.identity_key);
 }
 function setRosterVolume(userId:string,kind:'voice'|'screen',value:number){
  const person=peersRef.current.find(peer=>peer.user_id===userId);
  if(kind==='voice'&&nightLevel(person)!==undefined)channelAudio.setNightLevel(userId,value,person?.identity_key);
  else channelAudio.setLevel(kind,userId,value,person?.identity_key);
 }
 function setMemberVolume(person:Peer,value:number){setRosterVolume(person.user_id,'voice',value)}
 function setShareVolume(person:Peer,value:number){setRosterVolume(person.user_id,'screen',value)}
 function changeMemberVolume(value:number){if(member)setMemberVolume(member,value)}
 function changeSharedVolume(id:string,value:number){const person=peers.find(peer=>peer.id===id);if(person)setShareVolume(person,value)}
 const [profileMember,setProfileMember]=useState<RosterMember|null>(null);
 function chatWithMember(member:RosterMember){
  if(member.id===user?.id||member.role==='robot')return;
  const identity=member.identity_key||peers.find(peer=>peer.user_id===member.id)?.identity_key;
  const friend=identity&&friends?.contacts?.find((contact:WorkspaceFriend)=>contact.key===identity&&contact.state==='accepted');
  if(friend){openFriendChat(friend);return;}
  setProfileMember({...member,identity_key:identity});setModal('channelMemberProfile');
 }
 function showMember(id:string){const person=peers.find(peer=>peer.id===id);if(person){setMember(person);setModal('member')}}
 const notify=useCallback((s:string)=>{setToast(s);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),5000)},[]);
 const {theme,choose:chooseTheme}=useColorTheme(notify);
 useEffect(()=>{
  const report=(event:Event)=>notify(lt(String((event as CustomEvent).detail||'')));
  window.addEventListener('tongpin-attachment-notice',report);
  return()=>window.removeEventListener('tongpin-attachment-notice',report);
 },[notify]);
 useEffect(()=>onDesktopMessage('tongpin-chat-download',({outcome})=>{
  const label=({failed:'下载中断，请重新下载',complete:'下载完成', 'not-found':'这个附件还未下载，或已被移动','source-missing':'找不到本机原文件，请从频道重新下载', 'pin-failed':'无法置顶这张图片','viewer-failed':'无法打开附件预览，请从聊天中重试。'} as Record<string,string>)[outcome];
  if(label)notify(lt(label));
 }),[notify]);
 useEffect(()=>onDesktopMessage('tongpin-companion-error',()=>notify(lt('无法开启桌宠模式'))),[notify]);
 const [watchPermission,setWatchPermission]=useState<any>(null);
 const [friendsCollapsed,setFriendsCollapsed]=useState(false);useEffect(()=>{try{setFriendsCollapsed(localStorage.getItem('tp_friends_collapsed')!=='false')}catch{}},[]);const collapseFriends=(value:boolean)=>{setFriendsCollapsed(value);try{localStorage.setItem('tp_friends_collapsed',String(value))}catch{}};const configureFriends=()=>{setModal('');collapseFriends(false);window.dispatchEvent(new Event('tongpin-friends-configure'));if(roomRef.current)setModal('friends')};
 const run=(fn:()=>Promise<unknown>)=>{void fn().catch(e=>notify(e.message))};
 const applyMessageUpdate=useCallback((value:any)=>{if(!value?.id||!value.data?.recalled)return;setMessages(list=>list.map(message=>message.id===value.id?{...message,data:value.data}:message));window.dispatchEvent(new CustomEvent('tongpin-message-update',{detail:value}))},[]);
 const applyHistoryClear=useCallback((value:{room:string,through:number})=>{if(!value?.room||!Number.isSafeInteger(value.through)||value.through<0)return;const through=Math.max(historyCutoffs.current.get(value.room)||0,value.through);historyCutoffs.current.set(value.room,through);if(roomRef.current?.id===value.room)setMessages(list=>list.filter(message=>message.id>through));window.dispatchEvent(new CustomEvent('tongpin-history-clear',{detail:{room:value.room,through}}))},[]);
 const recallMessage=useCallback(async(id:number)=>{const current=roomRef.current;if(!current)return;const result=await api('room/recall',{room:current.id,peer:peerRef.current,id});if(roomRef.current?.id!==current.id)return;applyMessageUpdate(result.message);for(const file of result.files||[])window.dispatchEvent(new CustomEvent('tongpin-file-update',{detail:{id:file.id,available:false,removedReason:'recalled'}}));notify(lt("消息已撤回"))},[applyMessageUpdate,notify]);
 useEffect(()=>{if(!room)return;let active=true;const original=room.rawTopic??room.topic;void loadRoomProfile(room).then(value=>{if(active&&(value.avatar!==room.avatar||value.topic!==room.topic||value.noticeSounds!==room.noticeSounds||!room.profileResolved||room.rawTopic===undefined)){setRoom(value);roomRef.current=value;setRooms(list=>list.map(item=>item.id===value.id?value:item))}}).catch(()=>{});return()=>{active=false}},[room?.id,room?.rawTopic,room?.topic]);
 async function changeRoomAvatar(avatar:string){const current=roomRef.current;if(!current)return;const changed=await saveRoomProfile(current,avatar,topic=>api('room/update',{room:current.id,peer:peerRef.current,name:current.name,topic}));updateRoomInfo(changed);roomRef.current=changed;setRoom(changed);notify(lt('频道头像已更新'))}
 async function changeRoomSounds(enabled:boolean){const current=roomRef.current;if(!current)return;const changed=await saveRoomProfile({...current,noticeSounds:enabled},current.avatar||'',topic=>api('room/update',{room:current.id,peer:peerRef.current,name:current.name,topic}));if(roomRef.current?.id!==current.id)return;updateRoomInfo(changed);roomRef.current=changed;setRoom(changed);if(!enabled)channelSounds.current?.silence();notify(lt('频道提示音设置已同步'))}
 const reloadRooms=async()=>{const epoch=++roomListEpoch.current;const client=window.tongpin as any;
  const origin=client?.info?.();
  const local=client?.localRooms?.({withStatus:true}).then((value:any)=>{
   if(epoch!==roomListEpoch.current)return;
   setHomeHost(value.host);setHomeP2P(value.p2p);setHomeUser(value.user?.id||'');
   setHomeRooms(old=>value.rooms.map((r:Room)=>{const cached=old.find(v=>v.id===r.id&&v.rawTopic===r.topic);return{...(cached||{}),...cleanRoom(r),_local:true}}));
  });
  const started=performance.now();
  const remote=api('rooms').then(async r=>{
   const measured=Math.round(performance.now()-started),before=await origin;
   const values=await Promise.all(r.rooms.map((value:Room)=>loadRoomProfile(value).catch(()=>cleanRoom(value))));
   const after=await client?.info?.();
   if(epoch!==roomListEpoch.current||before?.remoteAddress!==after?.remoteAddress)return;
   setRemoteHost(after?.remoteAddress?{address:after.remoteAddress,availability:{state:'online',latency:measured}}:undefined);
   setRooms(values);
   if(client&&!local&&!after?.remoteAddress)setHomeRooms(values.map(value=>({...value,_local:true})));
  },async error=>{
   const address=(await origin)?.remoteAddress;
   if(address&&epoch===roomListEpoch.current&&address===(await client?.info?.())?.remoteAddress&&epoch===roomListEpoch.current){
    setRemoteHost({address,availability:{state:error?.status?'unknown':'offline'}});
   }
   throw error;
  });
  const result=await Promise.allSettled([local,remote]);if(result[1].status==='rejected')throw result[1].reason;
 };
 const open=(m:string,tabs=false)=>{
  if(web&&m==='robots')return;
  const desktopJoin=desktop&&m==='join';
  if(m==='create'||m==='join')setChannelDialogTabs(tabs||desktopJoin);
  if(!user&&!desktopJoin&&!['help','auth'].includes(m)){
   pending.current=m;setAuthMode('register');setModal('auth');return;
  }
  setModal(m);
 };
 async function openLocal(){if(roomRef.current)await leave();setNetwork(await window.tongpin!.local());const current=await api('auth/me');setUser(current.user);setRooms([]);if(current.user){await reloadRooms();setModal('create')}else{pending.current='create';setAuthMode('login');setModal('auth')}}
 async function joinFriend(key:string){const value=await(window.tongpin as any).friendsRoom({action:'request',key});requestedRooms.current.add(value.requestId);setFriends(value);window.dispatchEvent(new Event('tongpin-friends-changed'));notify(lt('申请已发送，等待对方同意'))}
 async function joinApprovedFriend(id:string){
  if(friendJoining.current)return;
  friendJoining.current=true;
  try{
   await leave(false,true);
   const info=await(window.tongpin as any).friendsJoin({id});
   roomListEpoch.current++;setNetwork(info);
   const current=await api('auth/me');setUser(current.user);
   await enterByCode(info.code,info.mode==='guest');
   void reloadRooms().catch(()=>{});setModal('');
   window.dispatchEvent(new Event('tongpin-friends-changed'));
  }finally{friendJoining.current=false}
 }

 function dismissModal(){if(modal==='p2p'){closeP2P();return}if(modal==='watch'){if(watchPreparation.current?.starting)return;cancelWatchPreparation()}if(modal==='recovery')run(finishRecovery);else setModal('')}
 const [p2pReturn,setP2pReturn]=useState<'network'|'invite'|'create'|'p2p-open'>('network');
 const [p2pEntries,setP2PEntries]=useState<P2PEntries|null>(null),[p2pReadError,setP2PReadError]=useState('');
 const [p2pLineId,setP2PLineId]=useState('');
 const [p2pOpening,setP2POpening]=useState<{room:Room,enter:boolean}|null>(null);
 const p2pDiagnostic=useP2PCheck();
 const pickingP2P=desktop&&(modal==='p2p-open'||modal==='create'&&networkMode==='p2p');
 useEffect(()=>{
  p2pDiagnostic.clear();
  if(!pickingP2P)return;
  let active=true;
  setP2PEntries(null);setP2PReadError('');
  void window.tongpin!.p2pEntryInfo().then(value=>{
   if(!active)return;
   setP2PEntries(value);
   setP2PLineId(current=>{
    const preferred=modal==='p2p-open'?p2pOpening?.room.p2pLineId:'';
    return [current,preferred,value.activeId].find(id=>value.entries.some(line=>line.id===id))||'';
   });
  }).catch(error=>{if(active)setP2PReadError(error.message)});
  return()=>{active=false};
 },[pickingP2P,modal,p2pOpening?.room.id]);
 function openP2P(from:typeof p2pReturn){setP2pReturn(from);setModal('p2p')}
 function closeP2P(){setModal(p2pReturn)}
 function pickP2PFor(channel:Room,enterRoom:boolean){
  setP2PLineId(channel.p2pLineId||'');setP2POpening({room:channel,enter:enterRoom});setModal('p2p-open');
 }
 function chooseP2P(id:string){setP2PLineId(id);p2pDiagnostic.clear()}
 async function applyP2P(allowUnverified=false){
  if(busy||!p2pOpening||!p2pLineId)return;
  setBusy(true);
  try{
   if(!allowUnverified&&!(await p2pDiagnostic.test({lineId:p2pLineId}))?.ok)return;
   const opened=p2pOpening.room;
   const {lineId}=await window.tongpin!.p2pSelectLine({room:opened.id,lineId:p2pLineId});
   const next={...opened,p2pLineId:lineId};
   setHomeRooms(rooms=>rooms.map(item=>item.id===next.id?next:item));
   if(roomRef.current?.id===next.id){roomRef.current={...roomRef.current,p2pLineId:lineId};setRoom(roomRef.current)}
   if(p2pOpening.enter)await enterSidebarRoom(next);
   setModal('');notify(lt('已启用本次选择的 P2P 线路'));
  }catch(error){notify((error as Error).message)}finally{setBusy(false)}
 }
 const p2pPicker=(origin:'create'|'p2p-open')=><P2PLinePicker entries={p2pEntries} error={p2pReadError} lineId={p2pLineId}
  onChange={chooseP2P} onConfigure={()=>openP2P(origin)} onTest={()=>void p2pDiagnostic.test({lineId:p2pLineId})} disabled={busy} check={p2pDiagnostic.check}/>;
 async function showNetwork(mapping?:RoomMapping,roomId=roomRef.current?.id){
  if(!window.tongpin)return;
  const info=await window.tongpin.info();
  const scoped=info.mode==='host'&&(mapping||roomRef.current?.hostMapping||homeRooms.find(r=>r.id===roomId)?.hostMapping)||null;
  setNetwork(info);setNetworkRoomMapping(scoped&&roomId?{...scoped,room:roomId}:null);setPublicAddress(info.address);setExternalPort(String(scoped?.externalPort??info.externalPort));setDiagnostic(null);setModal('network');
 }
 async function showPorts(){
  if(!window.tongpin)return;const info=await window.tongpin.info();setNetwork(info);setHostPort(String(info.port));setMappedPort(String(info.externalPort));setSamePort(info.port===info.externalPort);setPortError('');setPortStatus('');setModal('ports');
 }
 async function savePorts(e:FormEvent){
  e.preventDefault();setBusy(true);setPortError('');setPortStatus('');
  try{const info=await window.tongpin!.ports({port:Number(hostPort),externalPort:Number(mappedPort)});setNetwork(info);setExternalPort(String(info.externalPort));setHostPort(String(info.port));setMappedPort(String(info.externalPort));
   const message=info.portChanged?(info.running?lt("新端口已生效。请更新路由器映射，复制新邀请给朋友。"):lt("新端口已保存，下次启动房主服务时使用。")):lt("外部端口已保存，软件监听端口保持不变。");setPortStatus(message);notify(message);
  }catch(e){setPortError((e as Error).message)}finally{setBusy(false)}
 }
 async function refreshMusic(){const result=await window.tongpin!.musicSources();setMusicSources(result.sources||[]);setMusicSupported(result.supported)}
 async function openMusic(){if(blocked(16)){notify(lt("管理员已关闭你的一起听"));return}if(!room){open('create');return}setModal('music');if(desktop)await refreshMusic();else setMusicKind('tab')}
 async function syncMedia(){if(rtc.current instanceof HostRelayRTC)await rtc.current.setMedia(micStream.current,screenRef.current,(!musicFocusRef.current||musicFocusRef.current===peerRef.current)?musicStream.current:null,cameraRef.current);else await rtc.current?.setMedia(micStream.current,screenRef.current,cameraRef.current)}
 useEffect(()=>{const now=Date.now()+clockOffset.current,active=[...peers];if(musicStream.current){const index=active.findIndex(p=>p.id===peerRef.current),own={...active[index],id:peerRef.current,role:active[index]?.role||'member',music:1,music_source:musicTag(musicName.current,musicStamp.current)};if(index<0)active.push(own as Peer);else active[index]=own as Peer}const next=focusTracker.current.update(active,now);if(next!==musicFocusRef.current){musicFocusRef.current=next;setMusicFocus(next);void syncMedia().catch(()=>{})}if(musicStream.current&&next!==peerRef.current){void stopMusic().catch(()=>{});notify(lt("其他播放者已接管，你的一起听已结束，需要时请重新开启。"))}},[peers]);
 async function stopMusic(){musicAbort.current?.abort();musicAbort.current=null;musicGeneration.current++;musicCapture.current?.close();musicCapture.current=null;musicStream.current=null;musicName.current='';setMusic('');await syncMedia();await mediaState()}
 async function startMusic(source?:any){
  if(!roomRef.current||blocked(16))return;setBusy(true);const generation=++musicGeneration.current;musicAbort.current?.abort();const controller=new AbortController();musicAbort.current=controller;
  try{
   musicCapture.current?.close();musicCapture.current=null;musicStream.current=null;musicName.current='';setMusic('');if(rtc.current instanceof HostRelayRTC)rtc.current.stopCapture('music');
   // Invoke the browser picker directly in the click gesture, before any network await.
   const capture=source?await nativeMusic(source,()=>run(stopMusic)):await tabMusic(()=>run(stopMusic),{browser:musicBrowser,signal:controller.signal});
   if(!roomRef.current||generation!==musicGeneration.current||blocked(16)){capture.close();return}
   musicCapture.current=capture;musicStream.current=capture.stream;musicName.current=capture.name;musicStamp.current=Date.now()+clockOffset.current;musicFocusRef.current=peerRef.current;setMusicFocus(peerRef.current);setMusic(capture.name);await syncMedia();await mediaState();setModal('');notify(lt("一起听已开启：只传所选来源的声音，麦克风可独立开关"));
  }catch(e){if(generation===musicGeneration.current){musicCapture.current?.close();musicCapture.current=null;musicStream.current=null;musicName.current='';setMusic('');await syncMedia();await mediaState()}if((e as DOMException).name!=='NotAllowedError'&&(e as DOMException).name!=='AbortError')throw e}finally{if(musicAbort.current===controller)musicAbort.current=null;setBusy(false)}
 }
 async function manageRoom(action:string){
  if(!managed)return;setBusy(true);try{if(roomRef.current?.id===managed.id&&(!managed._local||network?.mode!=='guest'))await leave();const result=managed._local?await(window.tongpin as any).localRooms({action,room:managed.id}):await api('room/'+action,{room:managed.id});await reloadRooms();if(desktop)setNetwork(await window.tongpin!.info());if(action==='delete'){setManaged(null);setModal('');notify(lt("频道和聊天记录已删除"))}else{setManaged({...result.room,_local:managed._local});notify(action==='pause'?lt("频道已停止，聊天记录已保留"):lt("频道已重新启用，可以进入并邀请朋友"))}}finally{setBusy(false)}
 }
 async function saveNetwork(){const info=await window.tongpin!.configure({address:publicAddress,...(networkRoomMapping?{}:{externalPort:Number(externalPort)})});setNetwork(info);notify(lt("地址已保存。请按下方说明完成路由器映射，外网连通尚未验证"))}

 useEffect(()=>{
  let active=true;
  if(window.tongpin){
   setWeb(!!window.tongpinWeb);
   setDesktop(!window.tongpinWeb);
   run(async()=>{const info=await window.tongpin!.info();if(active){setNetwork(info);setCloseAction(info.closeAction||'ask')}});
  }
  setChatOpen(document.documentElement.clientWidth>1000);
  const invite=new URLSearchParams(location.search).get('invite');
  if(invite){setCode(invite);pending.current='join'}
  run(async()=>{
   let signedIn:User|null;
   try{signedIn=(await api('auth/me')).user}
   catch(error){if(active){setStartupAccount('failed');throw error}return}
   if(!active)return;
   setUser(signedIn);
   if(invite){setModal(signedIn?'join':'auth');if(!signedIn)setAuthMode('login')}
   setStartupAccount('ready');
   if(signedIn)await reloadRooms();
  });
  try{setConnectMode(localStorage.getItem('tp_connect_mode')||'auto')}catch{}
  try{setTurn(localStorage.getItem('tp_turn')||'');setQuality(localStorage.getItem('tp_quality')||'1080')}catch{}
  return()=>{
   active=false;shareAbort.current?.abort();generation.current++;musicAbort.current?.abort();musicAbort.current=null;musicGeneration.current++;
   musicCapture.current?.close();screenAudioCapture.current?.close();cameraRef.current?.getTracks().forEach(t=>t.stop());uploadAbort.current?.abort();rtc.current?.close();micStream.current?.getTracks().forEach(t=>t.stop());screenRef.current?.getTracks().forEach(t=>t.stop());
  };
 },[]);
 useEffect(()=>{if(!messageLocation)bottom.current?.scrollIntoView({behavior:'smooth'})},[messages,messageLocation]);
 useEffect(()=>{setVideoError(false);setWatchQuality('original')},[watch?.url]);
 useEffect(()=>{watchRef.current=watch},[watch]);
 function stopLocal(keepMic=false){if(!keepMic)clearMicrophone();cancelWatchPreparation();channelSounds.current?.reset();focusTracker.current=new MusicFocus();musicFocusRef.current='';setMusicFocus('');shareAttempt.current++;shareAbort.current?.abort();shareAbort.current=null;setShareBusy(false);setDeviceMenu('');cameraAttempt.current++;setCameraBusy(false);ownPolicy.current={room:'',locks:0,revision:-1};policyCache.current.clear();peersRef.current=[];setOwnLocks(0);uploadAbort.current?.abort();uploadAbort.current=null;setUpload(null);cameraRef.current?.getTracks().forEach(track=>{track.onended=null;track.stop()});cameraRef.current=null;setCamera(null);screenAudioCapture.current?.close();screenAudioCapture.current=null;musicAbort.current?.abort();musicAbort.current=null;musicGeneration.current++;musicCapture.current?.close();musicCapture.current=null;musicStream.current=null;musicName.current='';setMusic('');rtc.current?.close();rtc.current=null;screenRef.current?.getTracks().forEach(t=>{t.onended=null;t.stop()});screenRef.current=null;setScreen(null);setRemotes({});setPeers([]);setLatency(null);setPeerMetrics({})}
 async function leave(refresh=true,switching=false,notifyHost=true){
  generation.current++;
  roomConfig.current=null;
  const old=roomRef.current,oldPeer=peerRef.current;
  roomRef.current=null;peerRef.current='';voiceGroupRef.current='';setVoiceGroup('');setRoomWatching(null);setMentionAllSupported(false);
  setAnnouncementQuote(null);setMessageLocation(undefined);setInboxLegacyRows(null);stopLocal();
  setRoom(null);setWatch(null);setMessages([]);setConnection(lt("准备好与朋友连接"));
  if(old&&notifyHost){
   const departure=api('room/leave',{room:old.id,peer:oldPeer,...(switching?{switching:true}:{})}).catch(()=>{});
   if(switching)await departure;
  }
  if(refresh)void reloadRooms().catch(()=>{});
 }
 async function leaveVoice(){
  const channel=roomRef.current;
  const offline=network?.mode==='guest'&&savedWorkspace.some(row=>row.code===channel?.code&&['offline','endpoint_changed'].includes(row.state));
  if(groupSupported&&channel&&workspace==='channels'&&!offline)await enter(channel,TEXT_ONLY_GROUP);
  else await returnHome();
 }
 async function returnHome(){
  setWorkspace('home');setTab('voice');setSidePane('closed');setDraggedMember(null);
  if(roomRef.current||joining.current||switchingSaved.current){await leave();notify(lt('已返回我的客厅'))}
 }
 async function moveRoomMember(member:RosterMember,group:Group){
  const current=roomRef.current;
  if(!current||!member.peer)return;
  const result=await api('room/move-member',{room:current.id,member:member.id,group:group.id});
  notify(lt(result.moved?'已将「{0}」移到「{1}」':'正在将「{0}」移到「{1}」',member.name,groupName(group)));
  window.dispatchEvent(new Event('tongpin-channel-activity'));
 }
 function groupPreference(r:Room,value?:string){
  if(!account)return '';
  const key='tp_room_group:'+account+':'+workspaceKey(r.code,r.id);
  try{
   if(value===undefined){const saved=localStorage.getItem(key)||'';return /^[a-f0-9-]{36}$/.test(saved)?saved:''}
   if(value)localStorage.setItem(key,value);
   else localStorage.removeItem(key);
  }catch{}
  return '';
 }
 async function enter(r:Room,preferredVoice?:string,moveId='',remoteConfig?:Record<string,any>){
  if(r.status==='paused'){setManaged(r);setModal('manage');return}
  if(joining.current)return;
  const isGroupSwitch=roomRef.current?.id===r.id&&preferredVoice!==undefined;
  joining.current=true;setJoiningRoom(r.id);if(isGroupSwitch)setJoiningGroup(preferredVoice);
  let id='',attempt=0,committed=false;
  try{
   const cached=isGroupSwitch&&roomConfig.current?.room===r.id?roomConfig.current.value:undefined;
   const before=generation.current,config=remoteConfig??cached??await api('config'+(desktop?'?'+new URLSearchParams({room:r.id}):''));
   if(generation.current!==before)return;
   const grouped=!!config.channelGroups&&config.transport==='host-wss';
   const restoring=grouped&&preferredVoice===undefined;
   let targetVoice=restoring?groupPreference(r):preferredVoice||'';
   if(!grouped&&targetVoice===TEXT_ONLY_GROUP)targetVoice='';
   if(roomRef.current?.id===r.id&&voiceGroupRef.current===targetVoice){
    if(modernRef.current){setWorkspace('channels');setTab('voice')}
    return;
   }
   const previous=roomRef.current,sameRoom=previous?.id===r.id;
   if(previous&&!sameRoom)await leave(false);
   const pendingGeneration=generation.current;id=crypto.randomUUID();
   const joinPeer=()=>api('room/enter',{room:r.id,peer:id,protocol:3,...(config.groupMove?{groupMove:1}:{}),...(moveId?{moveId}:{}),...(targetVoice?{voiceGroup:targetVoice}:{})});
   let result;
   try{result=await joinPeer()}catch(error){
    const failure=error as Error&{code?:string,status?:number};
    if(!restoring||!targetVoice||generation.current!==pendingGeneration||failure.code!=='GROUP_ACCESS_DENIED'&&failure.status!==404)throw error;
    groupPreference(r,'');targetVoice='';result=await joinPeer();
    notify(lt('上次的房间已不可用，已进入公共客厅'));
   }
   if(generation.current!==pendingGeneration)return;
   if(r.hostMapping)result.room.hostMapping=r.hostMapping;
   if(targetVoice&&result.voiceGroup!==targetVoice)throw Error(lt('频道主机尚不支持语音分组，请升级后再试'));
   if(grouped&&targetVoice!==TEXT_ONLY_GROUP&&(!moveId||result.temporaryGroup))groupPreference(r,result.temporaryGroup?'':targetVoice);
   attempt=++generation.current;
   const carryMic=sameRoom&&targetVoice!==TEXT_ONLY_GROUP&&!moveId&&!result.temporaryGroup&&
    !(result.room.media_locks&1)&&!callAudioRef.current&&micStream.current?.getAudioTracks().some(track=>track.readyState==='live');
   if(sameRoom)stopLocal(!!carryMic);
   roomConfig.current={room:r.id,value:config};
   setSideGroup({kind:'text',id:targetVoice===TEXT_ONLY_GROUP?'':targetVoice});
   if(!sameRoom){paneBeforeGroups.current='closed';setSidePane('closed')}
   if(!sameRoom&&modernRef.current)setChatOpen(false);
   setSecureControls(!!config.secureControls);setMessageRecallSupported(!!config.messageRecall);setRoomCapacityEditable(!!config.roomCapacityEdit);setGroupSupported(grouped);
   setMentionAllSupported(config.channelMentionAll===1);
   let ice=config.iceServers||[];
   try{const custom=JSON.parse(localStorage.getItem('tp_turn')||'[]');if(Array.isArray(custom)&&custom.length)ice=ice.concat(custom)}catch{}
   setHasTurn(ice.some((x:RTCIceServer)=>JSON.stringify(x.urls).includes('turn')));setLanAddresses(config.lan||[]);setLanAddress(config.lan?.[0]||'');
   const active=()=>generation.current===attempt;
   const onRemote=(pid:string,media:RemoteMedia|null)=>{if(active()&&pid!==id)setRemotes(prev=>{const next={...prev};if(media){if(prev[pid]===media)return prev;next[pid]=media}else{if(!prev[pid])return prev;delete next[pid]}return next})};
   const event=(e:any)=>{
    if(!active())return;
    if(['message','message-update','file-update','history-clear'].includes(e.type))
     window.dispatchEvent(new CustomEvent('tongpin-chat-event',{detail:{...e,room_id:r.id}}));
    if(e.type==='announcement')window.dispatchEvent(new Event('tongpin-announcement'));
    if(e.type==='room-update')updateRoomInfo(e.data);
    if(e.type==='media-policy')receivePolicy(e.data);
    if(e.type==='file-update')updateFile(e.data);
    if(e.type==='history-clear')applyHistoryClear(e.data);
    if(e.type==='message-update')applyMessageUpdate(e.data);
    if(e.type!=='message'||e.id<=(historyCutoffs.current.get(r.id)||0))return;
    const recipient=currentUser.current?.id;
    if(recipient&&e.user_id!==recipient&&!mutedChannels.current[workspaceKey(r.code,r.id)]){
     const kind=chatMentionKind(decodeChat(e.data?.text).parts,recipient,e.data?.mentionAll);
     if(kind)notify(lt(kind==='mention-all'?'{0} @了全体成员':'{0} @了你',e.name));
    }
    setMessages(prev=>prev.some(m=>m.id===e.id)?prev:[...prev.slice(-199),e]);
   };
   const useServerVoice=connectMode==='auto'&&desktop&&typeof config.voiceUDP==='boolean'&&r.network_mode==='portmap';
   const options={iceServers:ice,mode:targetVoice||useServerVoice?'relay':connectMode,sendSignal:(target:string,data:unknown)=>api('room/signal',{room:r.id,peer:id,target,data}),onPeers:(people:Peer[])=>{if(active()){receivePeers(people,r.id)}},onEvent:event,onWatch:(value:Watch)=>{if(active())receiveWatch(value)},onMove:(value:RoomMove)=>{if(active())void applyRoomMove(r,value)},onFatal:(message:string)=>{if(active())run(()=>leaveAfterRemoval(r,message))}};
   const engine=targetVoice===TEXT_ONLY_GROUP?null:config.transport==='host-wss'?new HybridRTC(id,r.id,onRemote,(message:string)=>{if(active())setConnection(message)},options):new RoomRTC(id,ice,options.sendSignal,onRemote,setConnection);
   rtc.current=engine;if(engine instanceof HostRelayRTC)await engine.setQuality(quality);peerRef.current=id;voiceGroupRef.current=result.voiceGroup||'';setVoiceGroup(voiceGroupRef.current);roomRef.current=result.room;ownPolicy.current={room:result.room.id,locks:result.room.media_locks||0,revision:result.room.media_revision||0};setOwnLocks(result.room.media_locks||0);if((result.room.media_locks||0)&2){deafRef.current=true;setDeaf(true)}committed=true;cursor.current=result.cursor;clockOffset.current=result.now-Date.now();lastRevision.current='';setRoom(result.room);setLastRoomId(result.room.id);watchRef.current=result.room.watch;setWatch(result.room.watch);setRoomWatching(null);setMessages(result.history.filter((message:any)=>message.id>(historyCutoffs.current.get(result.room.id)||0)));setTab('voice');if(modernRef.current){setWorkspace('channels');window.dispatchEvent(new Event('tongpin-channel-activity'))}setModal('');setConnection(lt(targetVoice===TEXT_ONLY_GROUP?'正在浏览频道':'已进入房间 · 等朋友加入'));
   if(engine&&!moveId&&!result.temporaryGroup&&!blocked(1)&&!callAudioRef.current){
    const localAccount=currentUser.current?.localId||currentUser.current?.id||'',intent=micIntent.current;
    const shouldOpen=()=>active()&&micIntent.current===intent&&!!localAccount&&
     (currentUser.current?.localId||currentUser.current?.id)===localAccount&&
     channelAudio.autoMicEnabled(localAccount);
    void channelAudio.load(localAccount).then(()=>{if(shouldOpen())return openMicrophone(shouldOpen)})
     .catch(error=>{if(active())notify(error.message)});
   }
  }finally{if(id&&!committed)await api('room/leave',{room:r.id,peer:id}).catch(()=>{});joining.current=false;setJoiningRoom('');setJoiningGroup(null)}
 }
 async function applyRoomMove(room:Room,move:RoomMove){
  if(!move?.id||lastRoomMove.current===move.id||joining.current||roomRef.current?.id!==room.id)return;
  lastRoomMove.current=move.id;
  try{
   await enter(room,move.group,move.id);
   if(roomRef.current?.id===room.id&&voiceGroupRef.current===move.group){
    notify(lt('{0} 将你移到了「{1}」',move.actor,move.name||lt('公共客厅')));
   }
  }catch(error){
   const failure=error as Error&{code?:string};
   if(failure.code!=='GROUP_MOVE_EXPIRED')notify(failure.message);
  }
 }
 useEffect(()=>{
  if(!room)return;const currentPeer=peerRef.current,attempt=generation.current;let canceled=false,timer:ReturnType<typeof setTimeout>;const live=()=>!canceled&&attempt===generation.current&&currentPeer===peerRef.current;
  const tick=async()=>{try{
   const state=await api('room/state?'+new URLSearchParams({room:room.id,peer:currentPeer,cursor:String(cursor.current)}));
   if(!live())return;
   if(state.move){await applyRoomMove(room,state.move);if(!live())return}
   updateRoomInfo(state.room);receivePeers(state.peers,room.id);if(Number.isFinite(state.watching))setRoomWatching(state.watching);
   if(!modernRef.current){
    const online=state.online??state.peers.length;
    setRooms(previous=>previous.some(item=>item.id===room.id&&item.online!==online)?previous.map(item=>item.id===room.id?{...item,online}:item):previous);
   }
   clockOffset.current=state.now-Date.now();rtc.current?.reconcile(state.peers.map((p:Peer)=>p.id));
   for(const e of state.events){if(!live())return;if(e.type==='signal'&&e.peer_id!==peerRef.current)await rtc.current?.signal(e.peer_id,e.data).catch(()=>setConnection(lt("正在重新协商连接")));if(e.type==='announcement')window.dispatchEvent(new Event('tongpin-announcement'));if(e.type==='room-update')updateRoomInfo(e.data);if(e.type==='media-policy')receivePolicy(e.data);if(e.type==='file-update')updateFile(e.data);if(e.type==='history-clear')applyHistoryClear(e.data);if(e.type==='message-update')applyMessageUpdate(e.data);if(e.type==='message'&&e.id>(historyCutoffs.current.get(room.id)||0))setMessages(prev=>prev.some(m=>m.id===e.id)?prev:[...prev.slice(-199),e]);cursor.current=Math.max(cursor.current,e.id)}
   receiveWatch(state.watch);setLatency(await rtc.current?.latency()??null);if(rtc.current instanceof HybridRTC)setPeerMetrics(rtc.current.peerMetrics());
  }catch(error){
   if(!live())return;
   let failure=error as Error&{code?:string};
   if(joining.current&&['PEER_EXPIRED','PEER_REPLACED'].includes(failure.code||''))return;
   if(failure.code==='PEER_EXPIRED'){
    setConnection(lt('频道连接暂时中断，正在恢复…'));
    try{
     const group=voiceGroupRef.current;
     await api('room/enter',{room:room.id,peer:currentPeer,protocol:3,resume:true,groupMove:1,...(group?{voiceGroup:group}:{})});
     if(live()){
      if(rtc.current instanceof HostRelayRTC)rtc.current.reconnectMedia();
      await mediaState();
     }
     else await api('room/leave',{room:room.id,peer:currentPeer}).catch(()=>{});
     return;
    }catch(e){failure=e as typeof failure}
   }
   if(live()&&voiceGroup&&voiceGroup!==TEXT_ONLY_GROUP&&(failure.code==='GROUP_ACCESS_DENIED'||(failure as any).status===404&&failure.message.includes('分组'))){
    notify(lt('你已无法进入此分组，已返回公共客厅'));
    await enter(room,'').catch(e=>setConnection(e.message));
    return;
   }
   if(live()&&['ROOM_UNAVAILABLE','PEER_REPLACED','PEER_KICKED'].includes(failure.code||'')){
    await leaveAfterRemoval(room,failure.message);
    return;
   }
   if(live())setConnection(failure.message+lt(" · 正在重试"));
  }finally{if(live())timer=setTimeout(tick,desktop?(document.hidden?5500:3000):700)}};void tick();
  const unload=()=>{void fetch('/api/room/leave',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({room:room.id,peer:currentPeer})})};window.addEventListener('pagehide',unload);
  return()=>{canceled=true;clearTimeout(timer);window.removeEventListener('pagehide',unload)};
 },[room?.id,voiceGroup]);
 const mediaReport=useRef<{peer:string,request:Promise<unknown>}|null>(null);
 async function mediaState(){
  const room=roomRef.current?.id,peer=peerRef.current;
  if(!room||voiceGroupRef.current===TEXT_ONLY_GROUP)return;
  const prior=mediaReport.current;
  const publish=()=>{
   if(roomRef.current?.id!==room||peerRef.current!==peer||voiceGroupRef.current===TEXT_ONLY_GROUP)return;
   return api('room/media',{room,peer,deaf:deafRef.current,mic:micRef.current,sharing:!!screenRef.current,camera:!!cameraRef.current,music:!!musicStream.current,music_source:musicTag(musicName.current,musicStamp.current)});
  };
  const request=prior?.peer===peer?prior.request.then(publish,publish):Promise.resolve().then(publish);
  mediaReport.current={peer,request};
  try{await request}
  finally{if(mediaReport.current?.request===request)mediaReport.current=null}
 }
 function installMicrophone(stream:MediaStream){
  const settings=channelAudio.current();
  updateMicrophoneGain(stream,settings.micVolume);
  void updateMicrophoneNoise(stream,settings.noiseLevel).catch(()=>{});
  micStream.current=stream;micRef.current=true;setLocalMicStream(stream);setMic(true);
  stream.getAudioTracks()[0]?.addEventListener('ended',()=>{
   if(micStream.current===stream){clearMicrophone();void syncMedia().then(mediaState).catch(()=>{})}
  },{once:true});
 }
 function clearMicrophone(){
  const stream=micStream.current;
  micOpening.current=null;micStream.current=null;micRef.current=false;setMic(false);setLocalMicStream(null);
  stream?.getTracks().forEach(track=>track.stop());
 }
 async function openMicrophone(automatic?:()=>boolean){
  if(!roomRef.current||!rtc.current||micRef.current||micOpening.current||blocked(1)||callAudioRef.current||automatic&&!automatic())return;
  if(!navigator.mediaDevices?.getUserMedia)throw Error(lt("当前浏览器不支持麦克风，请使用最新版 Chrome 或 Edge"));
  const expectedGeneration=generation.current,request=Symbol();micOpening.current=request;
  const current=()=>generation.current===expectedGeneration&&micOpening.current===request&&!blocked(1)&&!callAudioRef.current&&(!automatic||automatic());
  try{
   let acquired:MediaStream;
   const settings=channelAudio.current();
   try{acquired=await acquireMicrophone(inputDevice,settings.noiseLevel,settings.micVolume)}catch{if(current())throw Error(lt("无法使用麦克风，请检查浏览器权限和输入设备"));return}
   if(!current()){acquired.getTracks().forEach(track=>track.stop());return}
   installMicrophone(acquired);
   if(!automatic){
    channelAudio.change({lastMic:true},true);
   }
   await syncMedia();if(generation.current===expectedGeneration&&micStream.current===acquired)await mediaState();
  }finally{if(micOpening.current===request)micOpening.current=null}
 }
 async function toggleMic(){
  if(!roomRef.current){open('create');return}
  if(callAudioRef.current){notify(lt('好友通话中，频道麦克风保持关闭'));return}
  if(blocked(1)){notify(lt("管理员已关闭你的麦克风"));return}
  micIntent.current++;
  if(micRef.current||micOpening.current){
   channelAudio.change({lastMic:false},true);clearMicrophone();await syncMedia();await mediaState();return;
  }
  await openMicrophone();
 }
 async function stopShare(){screenAudioCapture.current?.close();screenAudioCapture.current=null;const s=screenRef.current;screenRef.current=null;s?.getTracks().forEach(t=>{t.onended=null;t.stop()});setScreen(null);await syncMedia();await mediaState()}
 async function refreshShareApps(){if(!window.tongpin?.shareAudioSources)return;const attempt=++shareSourcesRequest.current;setShareAppsLoading(true);try{const value=await window.tongpin.shareAudioSources();if(attempt!==shareSourcesRequest.current)return;setShareApps(value.sources||[]);setBlockedApps(value.blocked||[]);setShareAppsSupported(!!value.supported);setShareAppsError(value.supported?'':value.reason||lt("此系统暂不支持应用声音，可使用浏览器标签页共享"))}catch(error){if(attempt===shareSourcesRequest.current)setShareAppsError((error as Error).message)}finally{if(attempt===shareSourcesRequest.current)setShareAppsLoading(false)}}
 async function changeBlockedApp(source:{key:string,name:string},checked:boolean){if(!window.tongpin?.audioConfigure||audioSaving)return;setAudioSaving(true);shareSourcesRequest.current++;setShareAppsLoading(false);try{const blocked=checked?[...blockedApps.filter(app=>app.key!==source.key),{key:source.key,name:source.name}]:blockedApps.filter(app=>app.key!==source.key),result=await window.tongpin.audioConfigure({blocked});setBlockedApps(result.blocked)}catch(error){notify((error as Error).message)}finally{setAudioSaving(false)}}
 async function checkShareAudio(){if(!window.tongpin)return;const attempt=++shareCheckRequest.current;setShareChecking(true);setShareCheckError('');try{if(!window.tongpin.shareAudioStatus)throw Error(lt("此客户端暂不支持原因检查，请使用新版完整 EXE"));const result=await window.tongpin.shareAudioStatus();if(attempt===shareCheckRequest.current)setShareCheck(result)}catch(error){if(attempt===shareCheckRequest.current)setShareCheckError((error as Error).message)}finally{if(attempt===shareCheckRequest.current)setShareChecking(false)}}
 async function copyShareCheck(){if(!shareCheck)return;await navigator.clipboard.writeText(JSON.stringify({...shareCheck,mode:shareKind,applicationListError:shareAppsError||undefined,uiBusy:shareBusy},null,2));notify(lt("已复制声音检查结果，不含账号、密码和音频内容"))}
 useEffect(()=>{if(modal==='share'&&desktop){void refreshShareApps();void checkShareAudio()}return()=>{shareSourcesRequest.current++;shareCheckRequest.current++;}},[modal,desktop]);
 function cancelShareStart(){shareAttempt.current++;shareAbort.current?.abort();shareAbort.current=null;setShareBusy(false)}
 async function startShare(){
  if(blocked(8)){notify(lt("管理员已关闭你的屏幕共享"));return}if(shareBusy)return;
  const attempt=++shareAttempt.current,expectedGeneration=generation.current,controller=new AbortController();shareAbort.current=controller;let stream:MediaStream|null=null,capture:any=null;let selectedKind=shareKind;setShareBusy(true);
  const current=()=>!controller.signal.aborted&&shareAttempt.current===attempt&&generation.current===expectedGeneration&&!!roomRef.current&&!blocked(8);
  try{
   if(shareKind==='tab'){capture=await browserTabShare(()=>{if(screenRef.current===capture?.stream)run(stopShare)},{browser:shareBrowser,quality,signal:controller.signal});stream=capture.stream;}
   else{
    let wholeDesktop=shareKind==='desktop',wantsSound=shareSound,sourceLabel='';let source:any=null;
    const desiredSurface=wholeDesktop?'monitor':'window';
    if(desktop&&hasTongpinScreenPicker()){
     const chosen=await capturePicker.choose({title:'选择共享内容',surfaces:['window','monitor'],initial:desiredSurface,audio:shareSound,quality,allowQuality:true,signal:controller.signal});
     stream=chosen.stream;wholeDesktop=chosen.surface==='monitor';sourceLabel=chosen.label;wantsSound=chosen.audio;
     selectedKind=wholeDesktop?'desktop':'application';setQuality(chosen.quality);
    }else{
     stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:desiredSurface,height:{ideal:Number(quality)},frameRate:{ideal:30,max:30}},audio:false,systemAudio:'exclude',selfBrowserSurface:'exclude'} as any);
     const track=stream.getVideoTracks()[0];
     if(track?.getSettings().displaySurface!==desiredSurface)throw Error(lt(wholeDesktop?"请选择整个屏幕；共享单个窗口请使用指定应用模式":'请选择单个应用窗口；共享整个屏幕请使用整个屏幕模式'));
     sourceLabel=track.label;
    }
    for(const track of stream.getAudioTracks()){stream.removeTrack(track);track.stop()}
    if(!current()){stream.getTracks().forEach(t=>t.stop());return}
    const capability=wholeDesktop?shareCheck?.desktop:shareCheck?.application;
    if(wantsSound&&(!desktop||capability?.available===false))throw Error(capability?.reason||lt("此设备暂时无法共享所选声音"));
    if(!wholeDesktop&&wantsSound){try{source=await (window.tongpin as any).windowAudioSource({label:sourceLabel,surface:'window'})}catch(error){notify(lt((error as Error).message))}}
    if(wantsSound&&(wholeDesktop||source)){let audioCapture:any=null;const ended=()=>{if(audioCapture&&screenAudioCapture.current===audioCapture&&screenRef.current){for(const track of screenRef.current.getAudioTracks()){screenRef.current.removeTrack(track);track.stop()}screenAudioCapture.current=null;void syncMedia();notify(wholeDesktop?lt("桌面声音已停止，画面仍在共享；请重新选择共享声音"):lt("所选应用的声音已结束，画面仍在共享"))}};audioCapture=await (wholeDesktop?nativeDesktopAudio(ended):nativeShareAudio(source,ended));capture=audioCapture;for(const track of capture.stream.getAudioTracks())stream.addTrack(track)}
   }
   if(!current()){capture?.close();stream?.getTracks().forEach(t=>t.stop());return}if(!stream||!stream.getVideoTracks().length||stream.getTracks().some(track=>track.readyState==='ended'))throw Error(lt("共享来源已关闭，请重新选择"));const previous=screenRef.current;if(previous&&previous!==stream){screenAudioCapture.current?.close();previous.getTracks().forEach(track=>{track.onended=null;track.stop()})}
   shareAbort.current=null;screenAudioCapture.current=capture;screenRef.current=stream;setScreen(stream);setTab('voice');if(modernRef.current)setWorkspace('channels');setModal('');stream.getVideoTracks()[0].contentHint='detail';stream.getVideoTracks()[0].onended=()=>run(stopShare);await syncMedia();await mediaState();notify(selectedKind==='tab'?lt("正在共享所选标签页的画面和声音"):stream.getAudioTracks().length?(selectedKind==='desktop'?lt("正在共享整个屏幕及其他应用声音，已排除声栖"):lt("正在共享画面，声音仅来自所选应用")):lt("正在共享画面，不采集任何系统声音"));
  }catch(error){capture?.close();stream?.getTracks().forEach(t=>t.stop());if(stream&&screenRef.current===stream){screenRef.current=null;screenAudioCapture.current=null;setScreen(null);await syncMedia().catch(()=>{});await mediaState().catch(()=>{})}if(current()&&(error as DOMException).name!=='NotAllowedError'&&(error as DOMException).name!=='AbortError')notify((error as Error).message)}finally{if(shareAttempt.current===attempt){shareAbort.current=null;setShareBusy(false)}}
 }
 async function changePassword(e:FormEvent){e.preventDefault();if(newPassword!==confirmPassword){notify(lt("两次新密码不一致"));return}setBusy(true);try{const result=await api('auth/password',{password:newPassword});setUser(result.user);setNewPassword('');setConfirmPassword('');setModal('account');notify(lt("密码已更改，旧登录凭据已失效"))}finally{setBusy(false)}}
 async function enterByCode(roomCode:string,remote:boolean){
  const attempt=generation.current;
   const [joined,config]=await Promise.all([api('rooms/join',{code:roomCode}),remote?api('config?'+new URLSearchParams({code:roomCode})).catch(()=>undefined):undefined]);
  if(attempt===generation.current)await enter(joined.room,undefined,'',config);
 }
 async function completeAuthentication(){if(pending.current==='auto-join'){pending.current='';await enterByCode(code,network?.mode==='guest');void reloadRooms().catch(()=>{});notify(lt("已进入频道，欢迎来到声栖"));return}await reloadRooms();setModal(pending.current||'');pending.current=''}
 async function submitAuth(e:FormEvent){e.preventDefault();setBusy(true);try{
  if(authMode==='recover'){const result=await api('auth/recover',{email,recovery:recoveryInput,password});setPassword('');setRecoveryInput('');setRecoveryCode(result.recoveryCode);recoveryNext.current='login';setUser(null);setRooms([]);setModal('recovery');notify(lt("密码已重置，旧登录已失效，请保存新的恢复码"));return}
  if(window.tongpin)setNetwork(await window.tongpin.rememberLogin({enabled:remember}));
  const result=await api('auth/'+authMode,{name,email,password});setUser(result.user);setPassword('');
  if(result.recoveryCode){setRecoveryCode(result.recoveryCode);recoveryNext.current='continue';setModal('recovery')}else{await completeAuthentication();notify(result.connectionNotice||lt("欢迎回来"))}
 }catch(e){notify((e as Error).message)}finally{setBusy(false)}}
 async function generateRecovery(e:FormEvent){e.preventDefault();setBusy(true);try{const result=await api('auth/recovery-code',{password});setPassword('');setRecoveryCode(result.recoveryCode);recoveryNext.current='account';setModal('recovery')}finally{setBusy(false)}}
 async function finishRecovery(){setRecoveryCode('');if(recoveryNext.current==='continue')await completeAuthentication();else if(recoveryNext.current==='login'){setAuthMode('login');setModal('auth')}else setModal('account')}
 async function changeMemberRole(target:string,role:'admin'|'member'){
  const current=roomRef.current;
  if(!current)throw Error(lt('频道不可用'));
  await api('room/role',{room:current.id,peer:peerRef.current,target,role});
  notify(lt(role==='admin'?'已设为管理员':'已取消管理员权限'));
 }
 async function memberAction(action:'kick'|'admin'|'member'){
  if(!roomRef.current||!member)return;
  setBusy(true);
  try{
   if(action==='kick'){
    await api('room/kick',{room:roomRef.current.id,peer:peerRef.current,target:member.id});
    notify(lt("成员已移出，1 分钟后可重新进入"));
   }else await changeMemberRole(member.user_id,action);
   setModal('');
  }finally{setBusy(false)}
 }
 async function createRoom(e?:FormEvent,allowUnverified=false){
  e?.preventDefault();
  if(desktop&&newFileOrigin==='archive'&&!newArchiveCode.trim()){notify(lt('请填写独立文件存储码'));return;}
  const mapping:RoomMapping|undefined=desktop&&networkMode==='portmap'?{
   port:Number(newTcpPort),externalPort:Number(newExternalPort||newTcpPort),
   udpPort:newUDPPort?Number(newUDPPort):null,externalUDPPort:newExternalUDPPort?Number(newExternalUDPPort):null,
  }:undefined;
  if(mapping&&![mapping.port,mapping.externalPort].every(port=>Number.isInteger(port)&&port>=1&&port<=65535)){notify(lt('请输入 1–65535 之间的 TCP 端口'));return}
  if(mapping&&![mapping.udpPort,mapping.externalUDPPort].every(port=>port==null||Number.isInteger(port)&&port>=1&&port<=65535)){notify(lt('请输入 1–65535 之间的 UDP 端口'));return}
  if(desktop&&networkMode==='p2p'&&!p2pLineId)return;
  setPendingAction('create');setBusy(true);
  try{
   if(desktop||web){
    const info=await window.tongpin!.info();
    if(info.mode==='guest'){await leave().catch(()=>{});setNetwork(await window.tongpin!.local());const current=await api('auth/me');setUser(current.user)}
    if(desktop&&networkMode==='p2p'&&!allowUnverified){
     if(!(await p2pDiagnostic.test({lineId:p2pLineId}))?.ok)return;
    }
   }
   const r=await api('rooms',{name:roomName,topic,max_members:Number(maxMembers),fileQuotaBytes:fileQuotaFromForm(fileQuotaAmount,fileQuotaUnit),fileUploadKBps:requireUploadRate(Number(newUploadRate)),
    fileOrigin:newFileOrigin==='host'?'host':'sender',...(newFileOrigin==='host'&&newUploadDirectory?{fileLocalPath:newUploadDirectory}:{}),
    ...(newFileOrigin==='archive'?{archiveCode:newArchiveCode.trim()}:{}),network_mode:web?'portmap':networkMode,...(desktop&&networkMode==='p2p'?{p2pLineId}:{}),...(mapping?{hostMapping:mapping}:{})});
   await reloadRooms();await enter(r.room,'');
   setRoomName('');setTopic('');setNewTcpPort('');setNewExternalPort('');setNewUDPPort('');setNewExternalUDPPort('');
   if(desktop){
    setNetwork(await window.tongpin!.info());
    if(mapping){
     await showNetwork(r.room.hostMapping||mapping,r.room.id);
     notify(lt('频道已启动，请映射 TCP {0} → {1}',mapping.externalPort,mapping.port));
    }else{
     setModal('invite');notify(lt(networkMode==='p2p'?'P2P 频道已创建。异地邀请使用你配置的入口':'局域网频道已启动，同一网络无需端口映射'));
    }
   }else notify(lt('房间创建好了，邀请朋友进来吧'));
  }catch(error){notify((error as Error).message)}
  finally{setBusy(false);setPendingAction('')}
 }
 async function joinRoom(e?:FormEvent,invitation=code){
  e?.preventDefault();setPendingAction('join');setBusy(true);
  try{
   let roomCode=channelInviteInput(invitation),remote=false;
   if((desktop||web)&&isChannelConnectionInvite(channelInviteInput(invitation))){
    if(web&&!user){pending.current='join';setAuthMode('login');setModal('auth');return}
    if(roomRef.current)await leave(false,true);
    const result=await window.tongpin!.connect(channelInviteInput(invitation));
    roomCode=result.code;remote=result.mode==='guest';
    setNetwork(result);setCode(roomCode);setRooms([]);
    const current=await api('auth/me');
    if(!current.user){
     pending.current='auto-join';setAuthMode('register');setModal('auth');
     notify(result.serverHosted?lt("已连接服务器，请登录本机账号后进入频道"):lt("已连接房主，请登录本机账号后进入频道"));
     return;
    }
    setUser(current.user);
   }else if(!user){
    pending.current='join';setAuthMode('login');setModal('auth');return;
   }
   await enterByCode(roomCode,remote);
   void reloadRooms().catch(()=>{});
  }catch(error){notify((error as Error).message)}
  finally{setBusy(false);setPendingAction('')}
 }
 async function saveUsername(event:FormEvent){event.preventDefault();setBusy(true);try{const result=await api('auth/name',{name:profileName});setUser(result.user);setPeers(list=>list.map(peer=>peer.id===peerRef.current?{...peer,name:result.user.name}:peer));setMessages(list=>list.map(message=>message.user_id===result.user.id?{...message,name:result.user.name}:message));setModal('account');notify(result.connectionNotice?lt("本机用户名已保存，连接恢复后同步：")+result.connectionNotice:lt("用户名已更新，身份和权限保持不变"))}finally{setBusy(false);setPendingAction('')}}
 async function sendMessage(e:FormEvent){e.preventDefault();if(!room||!text.trim())return;const value=text;setText('');try{await api('room/message',{room:room.id,peer:peerRef.current,text:value})}catch(e){setText(value);notify((e as Error).message)}}
 async function diagnoseConnection(){setDiagnosing(true);setDiagnostic(null);try{setDiagnostic(await window.tongpin!.diagnose(networkRoomMapping?{room:networkRoomMapping.room}:undefined))}finally{setDiagnosing(false)}}
 useEffect(()=>{
  if(!desktop||busy)return;
  const receive=async()=>{
   try{
    const value=await (window.tongpin as any)?.pendingInvite?.();
    if(value?.invite){setCode(value.invite);await joinRoom(undefined,value.invite);}
   }catch(error){notify((error as Error).message)}
  };
  void receive();
  window.addEventListener('focus',receive);
  return()=>window.removeEventListener('focus',receive);
 },[desktop,busy]);
 async function copyInvite(scope:'public'|'lan'=room?.network_mode==='lan'?'lan':'public',lineId?:string,format:'link'|'short'|'legacy'='link'):Promise<boolean>{if(!room)return false;if(desktop||web&&network?.mode==='guest'){try{const info=await window.tongpin!.invite(room.code,scope,scope==='lan'?lanAddress:undefined,lineId);await navigator.clipboard.writeText((format==='link'?info.link:format==='short'?info.shortCode:info.inviteCode)||info.inviteCode||info.url);notify(scope==='lan'?lt("同网邀请已复制，仅同一网络或组网内可用"):lt("异地邀请已复制，发给朋友即可"));return true}catch(e){notify((e as Error).message);await showNetwork();return false}}try{await navigator.clipboard.writeText(location.origin+'/?invite='+room.code);notify(lt("邀请链接已复制，发给朋友就可以加入"));return true}catch(e){notify((e as Error).message);return false}}

 function watchFallback(error?:string,source?:string,explicit=false){
  const key=(source||watchRef.current?.url||videoUrl)+':'+(watchRef.current?.session||'')+':'+watchReload;
  if(error&&!explicit&&watchFailures.current.has(key))return;
  watchFailures.current.add(key);
  if(watchFailures.current.size>30)watchFailures.current.delete(watchFailures.current.values().next().value!);
  const message=watchErrorMessage(error);setWatchParseError(message);if(!explicit)notify(lt(message));
 }
 async function endWatch(){const current=watchRef.current,r=roomRef.current;if(!current||!r)return;await api('room/watch',{action:'stop',room:r.id,peer:peerRef.current,session:current.session});if(roomRef.current?.id!==r.id||watchRef.current?.session!==current.session)return;watchRef.current=null;setWatch(null);setVideoUrl('');setVideoTitle('');setWatchSources({});setVideoError(false);setModal('');setWatchReload(n=>n+1);notify(lt('一起看已结束'))}

 const [watchInput,setWatchInput]=useState<'url'|'file'>('url');
 const [watchFile,setWatchFile]=useState('');
 async function chooseWatchFile(){
  const result=await (window.tongpin as any)?.watchChooseFile?.();
  if(result?.path)setWatchFile(result.path);
 }
 function cancelWatchPreparation(){
  const pending=watchPreparation.current;if(!pending||pending.starting)return;
  watchPreparation.current=null;setWatchPreparing('');
  void(window.tongpin as any)?.watchRelease?.({requestID:pending.id}).catch(()=>{});
 }
 useEffect(()=>{if(modal!=='watch')cancelWatchPreparation();setWatchParseError('')},[modal]);
 async function saveWatch(e:FormEvent){
  e.preventDefault();if(!room||watchPreparation.current)return;
  const current=room.id,input=videoUrl,local=watchInput==='file',pending={id:crypto.randomUUID(),starting:false,group:voiceGroupRef.current===TEXT_ONLY_GROUP?'':voiceGroupRef.current};let resolved:any;
  let bilibili=local?null:bilibiliVideo(input);
  watchPreparation.current=pending;setWatchParseError('');setWatchPreparing('resolve');
  const active=()=>watchPreparation.current===pending&&roomRef.current?.id===current;
  try{
   if(bilibili)resolved={source:bilibili.url,title:lt('B 站视频')};
   else try{
    if(!local&&!bilibiliShortURL(input)){for(const url of [input,...Object.values(watchSources).filter(value=>value.trim())])watchAddress(url,{allowLocalMarker:false})}
    const native=window.tongpin as any;if(!native?.watchResolve)throw Error('当前客户端无法解析这个视频');
    resolved=await native.watchResolve({...(local?{localPath:watchFile.trim().replace(/^\"|\"$/g,'')}:{url:input}),requestID:pending.id});if(!active())return;
    if(resolved.provider==='bilibili')bilibili=bilibiliVideo(resolved.source);
    if(local&&resolved?.ticket&&native.watchShare)resolved.share=await native.watchShare({ticket:resolved.ticket,room:current,group:pending.group});
   }catch(error){if(active()){if(local)setWatchParseError((error as Error).message);else watchFallback((error as Error).message,input,true)}return}
   if(!active())return;pending.starting=true;setWatchPreparing('start');
   const result=await api('room/watch',{action:'start',provider:bilibili?'bilibili':undefined,sourceId:resolved.share?.id,room:current,group:pending.group,peer:peerRef.current,url:resolved.source,sources:local||bilibili?[]:Object.entries(watchSources).filter(([,url])=>url.trim()).map(([quality,url])=>({quality,url})),title:videoTitle.trim()||resolved.title||(bilibili?lt('B 站视频'):lt('一起看')),seconds:0,playing:!!bilibili});
   if(!active())return;watchRef.current=result.watch;setWatch(result.watch);setVideoError(false);showWatch();setModal('');
  }catch(error){if(active())watchFallback((error as Error).message,input,true)}
  finally{
   if(resolved?.ticket)void(window.tongpin as any).watchRelease({ticket:resolved.ticket,lease:resolved.lease}).catch(()=>{});
   if(watchPreparation.current===pending){watchPreparation.current=null;setWatchPreparing('')}
  }
 }
 async function controlBilibili(kind:'play'|'pause'|'seek',seconds:number){
  const current=watchRef.current,r=roomRef.current;
  if(current?.provider!=='bilibili'||!r)return;
  const group=voiceGroupRef.current===TEXT_ONLY_GROUP?'':voiceGroupRef.current;
  const state=await api('room/watch',{action:'update',controlKind:kind,session:current.session,room:r.id,group,peer:peerRef.current,url:current.url,title:current.title,seconds});
  if(roomRef.current?.id===r.id&&watchRef.current?.session===current.session)receiveWatch(state.watch);
 }
 async function requestWatchControl(kind:'play'|'pause'|'seek',seconds:number,onDeferred?:()=>void){const w=watchRef.current,r=roomRef.current;if(!w||!r)return false;const capability=r.id+':'+w.session;if(watchControlCapability.current!==capability){const config=await api('config');if(config.watchControl!==1){notify(lt('请升级频道主机以使用播放授权'));return false}watchControlCapability.current=capability}const data={room:r.id,session:w.session};const result=await(window.tongpin as any).watchRequests({...data,action:'request',kind,seconds});if(!result.pending){if(watchRef.current?.session===w.session&&result.watch)receiveWatch(result.watch);return true}onDeferred?.();notify(lt('已发送申请，等待发起人同意'));for(let i=0;i<45;i++){await new Promise(resolve=>setTimeout(resolve,500));if(roomRef.current?.id!==r.id||watchRef.current?.session!==w.session)return false;const status=await(window.tongpin as any).watchRequests({...data,action:'status',id:result.id});if(status.status!=='pending'){if(status.status==='accepted'){if(status.watch)receiveWatch(status.watch);notify(lt('发起人已同意操作'))}else if(status.status!=='replaced')notify(lt(status.error||'申请未获同意，可以再次申请'));return status.status==='accepted'}}return false}
 function receiveWatch(value:Watch|null){setWatch(previous=>{if(!previous||!value||previous.session!==value.session)return value;return (Number.isSafeInteger(previous.sequence)&&Number.isSafeInteger(value.sequence)?value.sequence!<=previous.sequence!:value.changed<previous.changed)?previous:value})}
 const watchPublishing=useRef(false);
 async function publishWatch(){const v=videoRef.current,w=watchRef.current,r=roomRef.current;if(!v||!w||!r||w.provider==='bilibili'||watchPublishing.current||watchLocalSwitch.current||watchLocalControl.current||(v.readyState<2&&!(watchBuffering.current&&v.readyState>=1))||performance.now()<applying.current)return;if((w.owner||w.controller)!==user?.id)return;watchPublishing.current=true;try{const state=await api('room/watch',{action:'update',syncSample:true,baseRevision:w.revision,buffering:w.playing&&(watchBuffering.current||v.readyState<3&&!v.paused),session:w.session,room:r.id,peer:peerRef.current,url:w.url,sources:w.sources,title:w.title,seconds:v.currentTime,playing:v.ended?false:w.playing});if(watchRef.current?.session!==w.session)return;receiveWatch(state.watch)}finally{watchPublishing.current=false}}
 useEffect(()=>{if(!room||(watch?.owner||watch?.controller)!==user?.id||tab!=='watch')return;const timer=setInterval(()=>{if(videoRef.current&&watchRef.current?.playing)void publishWatch().catch(()=>{})},2000);return()=>clearInterval(timer)},[room?.id,tab,user?.id,watch?.controller,watch?.owner]);
 function saveSettings(){let entries;try{entries=JSON.parse(turn||'[]');if(!Array.isArray(entries)||entries.some(x=>!x.urls||!Array.isArray(x.urls)&&typeof x.urls!=='string'))throw 0}catch{notify(lt("TURN 配置需要为包含 urls 的 JSON 数组"));return}localStorage.setItem('tp_turn',JSON.stringify(entries));localStorage.setItem('tp_connect_mode',connectMode);localStorage.setItem('tp_quality',quality);setModal('');notify(lt("设置已保存，连接配置在下次进入房间时生效"))}
 useEffect(()=>{if(!user)return;const timer=setInterval(()=>{if(document.hidden)return;if(!modern)void reloadRooms().catch(()=>{});if(desktop)void window.tongpin!.info().then(setNetwork).catch(()=>{})},10000);return()=>clearInterval(timer)},[user?.id,desktop,modern]);
 const owner=room?.owner===user?.id;const myRole=peers.find(peer=>peer.id===peerRef.current)?.role;const mayKick=!!member&&member.user_id!==user?.id&&member.role!=='owner'&&(owner||(myRole==='admin'&&member.role!=='admin'));
 const canMentionAll=!!room&&mentionAllSupported&&(owner||myRole==='admin'||myRole===undefined&&(room.member_role==='admin'||channelGroups.data.canManage));
 const shares=[...(screen?[{id:peerRef.current,name:lt("你"),stream:screen}]:[]),...peers.filter(p=>p.id!==peerRef.current&&p.sharing&&!((p.media_locks||0)&8)&&remotes[p.id]?.video.getVideoTracks().length).map(p=>({id:p.id,name:p.name,stream:remotes[p.id].video}))];
 const memberCamera=(peer:Peer)=>peer.id===peerRef.current?camera:peer.camera&&!((peer.media_locks||0)&4)?remotes[peer.id]?.camera:null;const cameras=peers.filter(peer=>!!memberCamera(peer));const focusedPeer=peers.find(peer=>peer.id===focusedCamera);const focusedStream=focusedPeer?memberCamera(focusedPeer):null;
 const sharingCount=peers.filter(p=>p.id===peerRef.current?!!screen:!!p.sharing).length,watchingCount=watch?.url?(roomWatching??peers.filter(p=>p.role!=='robot'&&(p.id===peerRef.current?watchVisible:!!p.watching)).length):0;
 const mediaTiles:MediaTile[]=[...shares.map(item=>({key:item.id+':screen',peer:item.id,name:item.id===peerRef.current?(user?.name||lt("你")):item.name,kind:'screen' as const,stream:item.stream,quality:item.id===peerRef.current?quality:undefined,local:item.id===peerRef.current,latency:item.id===peerRef.current?latency:peerMetrics[item.id]?.latency??peers.find(peer=>peer.id===item.id)?.latency})),...cameras.map(peer=>({key:peer.id+':camera',peer:peer.id,name:peer.name,kind:'camera' as const,stream:memberCamera(peer)!,local:peer.id===peerRef.current,latency:peer.id===peerRef.current?latency:peerMetrics[peer.id]?.latency??peer.latency}))].sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')||a.kind.localeCompare(b.kind));
 const mediaMembers=mediaTiles.length?peers.map(peer=>({peer:peer.id,name:peer.name,avatar:peer.avatar,local:peer.id===peerRef.current,
  mic:!!(peer.id===peerRef.current?mic:peer.mic)&&!((peer.media_locks||0)&1)})):undefined;
 const wallQuality=async(item:MediaTile,value:string)=>{
  if(item.local){await changeQuality(value);return}
  if(!(rtc.current instanceof HybridRTC))throw Error(lt('当前连接无法调整远端画质'));
  await rtc.current.requestQuality(item.peer,value,item.kind);
 };

 async function leaveAfterRemoval(current:Room,message:string){
  if(roomRef.current?.id!==current.id)return;
  await leave().catch(()=>{});
  if(modernRef.current){
   if(current.code)await api('room/activity?'+new URLSearchParams({code:current.code})).catch(()=>{});
   window.dispatchEvent(new Event('tongpin-saved-changed'));
   void desktopInbox.refresh().catch(()=>{});
  }
  notify(message);
 }
 function friendAudio(active:boolean){
  callAudioRef.current=active;setCallAudio(active);
  if(!active||!micStream.current&&!micOpening.current)return;
  clearMicrophone();
  void syncMedia().then(mediaState).catch(()=>{});
 }
 const friendCalls=useFriendCall({
  account,service:friends?.source||'',enabled:modern&&!!account&&friends?.callVersion===1,
  acquire:async()=>{
   if(!navigator.mediaDevices?.getUserMedia)throw Error(lt('当前环境不支持好友直连语音'));
   const settings=channelAudio.current();
   return acquireMicrophone(inputDevice,settings.noiseLevel,settings.micVolume);
  },
  ice:()=>[],onActive:friendAudio,onError:notify,
 });
 async function refreshSaved(force=false){
  if(savedRequest.current||!account||!modern||(!force&&(joining.current||switchingSaved.current)))return;
  const epoch=savedEpoch.current;savedRequest.current=true;
  if(force)setWorkspaceRefreshing(true);
  try{
   const value=await window.tongpin!.savedList({refresh:force});
   if(epoch===savedEpoch.current)setSavedWorkspace(value.channels);
  }catch(e){if(force&&epoch===savedEpoch.current)notify((e as Error).message)}
  finally{if(epoch===savedEpoch.current){savedRequest.current=false;setWorkspaceRefreshing(false)}}
 }
 useEffect(()=>{
  savedEpoch.current++;savedRequest.current=false;setSavedWorkspace([]);setWorkspaceRefreshing(false);setSavedEdit(null);setMembershipExit(null);
  if(!modern||!account)return;
  let listPending=false,queued=false,stopped=false;
  const refreshRooms=()=>{if(stopped)return;if(listPending||joining.current||switchingSaved.current){queued=true;return}queued=false;listPending=true;void reloadRooms().catch(()=>{}).finally(()=>{listPending=false;if(queued)refreshRooms()})};
  const read=(event:Event)=>{
   const detail=(event as CustomEvent<{room:string,unread:number}>).detail;
   if(detail?.room!==roomRef.current?.id)return;
   roomListEpoch.current++;
   const apply=(values:Room[])=>values.map(room=>room.id===detail.room?{...room,unread:detail.unread}:room);
   setRooms(apply);setHomeRooms(apply);
   refreshRooms();
  };
  const update=()=>{if(!document.hidden){void refreshSaved();refreshRooms()}};
  update();
  const interval=setInterval(update,7000);
  window.addEventListener('tongpin-saved-changed',update);window.addEventListener('tongpin-channel-activity',refreshRooms);window.addEventListener('tongpin-channel-read',read);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
  return()=>{stopped=true;savedEpoch.current++;clearInterval(interval);window.removeEventListener('tongpin-saved-changed',update);window.removeEventListener('tongpin-channel-activity',refreshRooms);window.removeEventListener('tongpin-channel-read',read);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update)};
 },[modern,account]);
 async function enterSavedChannel(id:string){
  if(joining.current||switchingSaved.current)return;
  switchingSaved.current=true;setJoiningRoom(id);
  const leaving=leave(false,true),attempt=generation.current;
  const openSaved=async(fresh=false)=>{
   if(attempt!==generation.current)return;
   const info=await window.tongpin!.savedConnect({id,...(fresh?{fresh}:{})});
   if(attempt!==generation.current)return;
   roomListEpoch.current++;setNetwork(info);
   const prepared=info.mode==='guest'?info.prepared:undefined;
   const [current,membership,config]=await Promise.all([
    api('auth/me'),
    prepared||api('room/activity?'+new URLSearchParams({code:info.code})).catch(error=>{
     if(error.status!==404)throw error;
     return api('rooms/join',{code:info.code});
    }),
    prepared?.config??(info.mode==='guest'?api('config?'+new URLSearchParams({code:info.code})).catch(()=>undefined):undefined),
   ]);
   if(attempt!==generation.current)return;
   setUser(current.user);
   if(membership.room.code!==info.code)throw Object.assign(Error(lt('当前入口属于另一个频道，请使用目标频道的最新邀请码')),{code:'ROOM_ENDPOINT_CHANGED'});
   await enter(membership.room,undefined,'',config);
  };
  try{
   await leaving;
   try{await openSaved()}catch(error){
    const failure=error as Error&{code?:string,status?:number};
    if(failure.code!=='ROOM_ENDPOINT_CHANGED'&&failure.code!=='CHANNEL_SWITCHED'&&!(failure.status===409&&failure.code==='ROOM_UNAVAILABLE'&&failure.message===lt('频道已更换端口，请使用该频道最新的邀请码')))throw error;
    await openSaved(true);
   }
  }finally{switchingSaved.current=false;setJoiningRoom('');void reloadRooms().catch(()=>{});void refreshSaved()}
 }
 function quoteAnnouncement(link:AnnouncementLink,title:string){
  if(!roomRef.current)return;
  setAnnouncementQuote({...link,title,room:roomRef.current.id});
  const target:GroupTarget={kind:'text',id:voiceGroupRef.current===TEXT_ONLY_GROUP?'':voiceGroupRef.current};
  setSideGroup(target);setSidePane('chat');setWorkspace('channels');
  requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('.workspace-channel-side textarea')?.focus());
 }
 function showWatch(){if(modernRef.current)setWorkspace('channels');setTab('watch')}
 function toggleGroupDirectory(){
  if(sidePane==='groups'){setSidePane(paneBeforeGroups.current);return}
  paneBeforeGroups.current=sidePane;setSidePane('groups');
 }
 function selectSection(group:Group){
  if(!roomRef.current)return;
  setWorkspace('channels');
  if(group.kind==='announcement'){
   if(sidePane!=='groups'&&!(sidePane==='chat'&&sideGroup.kind==='announcement'))paneBeforeGroups.current=sidePane;
   setSideGroup(group);setSidePane('chat');return;
  }
  if(voiceGroupRef.current!==group.id){run(()=>enter(roomRef.current!,group.id));return}
  setTab('voice');setSideGroup(group);
 }
 function backToRoomDirectory(){
  setSideGroup({kind:'text',id:voiceGroupRef.current===TEXT_ONLY_GROUP?'':voiceGroupRef.current});
  setSidePane('groups');
 }
 function toggleRoomChat(){
  if(!modern||!groupSupported){if(chatOpen){setMessageLocation(undefined);setInboxLegacyRows(null)}setChatOpen(open=>!open);return}
  if(sidePane==='chat'&&sideGroup.kind==='text'){setMessageLocation(undefined);setSidePane('closed');return}
  setSideGroup({kind:'text',id:voiceGroup===TEXT_ONLY_GROUP?'':voiceGroup});
  setSidePane('chat');
 }
 useEffect(()=>{
 if(!room||!sideGroup.id||!channelGroups.data.groups.length)return;
  const current=channelGroups.data.groups.find(group=>group.kind===sideGroup.kind&&group.id===sideGroup.id);
  if(!current||current.allowed===false){const fallback:GroupTarget={kind:'text',id:voiceGroupRef.current===TEXT_ONLY_GROUP?'':voiceGroupRef.current};if(sideGroup.kind==='text'&&fallback.id===sideGroup.id)return;setSideGroup(fallback);notify(lt('你已无法进入此分组，已切回当前客厅'))}
 },[room?.id,sideGroup.kind,sideGroup.id,channelGroups.data.groups]);
 async function channelMembership(channel:Room,action:'read'|'leave'){
  const saved=!channel._local&&modernRef.current&&savedWorkspace.find(row=>row.code===channel.code&&row.membership);
  if(action==='leave'&&saved)return manageSaved(saved,action);
  const local=channel._local&&network?.mode==='guest';
  if(action==='leave'&&isCurrentRoom(channel)){
   await api('room/membership/leave',{room:channel.id});
   await leave().catch(()=>{});
  }else if(local)await (window.tongpin as any).localRooms({action,room:channel.id});
  else await api(action==='read'?'room/mark-read':'room/membership/leave',{room:channel.id});
  await reloadRooms().catch(()=>{});
  window.dispatchEvent(new Event('tongpin-saved-changed'));window.dispatchEvent(new Event('tongpin-channel-activity'));
  notify(lt(action==='read'?'已标记为已读':'已退出频道'));
 }
 async function manageSaved(row:any,action:'read'|'leave'){
  const value=await window.tongpin!.savedMembership!({id:row.id,action});
  setSavedWorkspace(value.channels);
  if(action==='leave'){
   roomListEpoch.current++;
   setRooms(rooms=>rooms.filter(room=>room._local||room.code!==row.code));
   if(roomRef.current?.code===row.code){
    await leave(false,false,false);
    setWorkspace('home');setSidePane('closed');
   }
   window.dispatchEvent(new Event('tongpin-saved-changed'));
  }
  window.dispatchEvent(new Event('tongpin-channel-activity'));
  notify(lt(action==='read'?'已标记为已读':value.localOnly?'已从本机移除频道，服务器端成员资格未确认':'已退出频道'));
 }
 function inboxActions():ActionInboxEntry[]{
  const items:ActionInboxEntry[]=[];
  for(const friend of (friends?.contacts||[]) as WorkspaceFriend[]){
   if(friend.state==='accepted'&&(friend.unread||0)>0)items.push({
    id:'dm:'+friend.key,kind:'friend',title:friend.name,detail:lt('{0} 条未读私聊',friend.unread||0),count:friend.unread,
    revision:friend.latestUnread===undefined?undefined:String(friend.latestUnread),open:()=>openFriendChat(friend)
   });
   if(friend.state==='pending'&&friend.direction==='incoming')items.push({
    id:'friend:'+friend.key,kind:'friend',title:lt('{0} 想加你为好友',friend.name),revision:friend.created===undefined?undefined:String(friend.created),
    open:()=>{setWorkspace('friends');setFriendDirectory('friends');},respond:async accept=>{
     const state=await (window.tongpin as any).friendsAction({action:accept?'accept':'decline',key:friend.key});
     setFriends(state);window.dispatchEvent(new Event('tongpin-friends-changed'));
     const accepted=state.contacts?.find((contact:WorkspaceFriend)=>contact.key===friend.key&&contact.state==='accepted');
     if(accept&&accepted&&state.chatVersion)openFriendChat(accepted);
     else{setWorkspace('friends');setFriendDirectory('friends');}
    }
   });
  }
  for(const entry of (friends?.roomRequests||[]) as {id:string;direction:string;status:string;kind:string;name:string;roomName:string}[]){
   const incoming=entry.direction==='incoming',canReply=incoming&&entry.status==='pending';
   const canJoin=entry.status==='accepted'&&(entry.kind==='invite'?incoming:!incoming);
   if(!canReply&&!canJoin)continue;
   const see=()=>{setWorkspace('friends');setFriendDirectory('friends');};
   items.push({id:'friend-room:'+entry.id,kind:'friend',title:lt(canReply?(entry.kind==='invite'?'{0} 邀请你加入房间':'{0} 申请加入房间'):'{0} 的房间可加入',entry.name),revision:entry.status,
    detail:entry.roomName,open:canJoin?()=>joinApprovedFriend(entry.id):see,respond:canReply?async accept=>{
     const state=await (window.tongpin as any).friendsRoom({id:entry.id,action:'reply',accept});
     setFriends(state);window.dispatchEvent(new Event('tongpin-friends-changed'));
     if(accept&&entry.kind==='invite')await joinApprovedFriend(entry.id);
     else if(accept&&roomRef.current)setWorkspace('channels');
     else see();
    }:undefined});
  }
  return items;
 }
 const shownChatFriend=friendChatOpen&&chatFriend?(friends?.contacts?.find((f:any)=>f.key===chatFriend.key)||chatFriend):null;
 const selectedSideGroup=channelGroups.data.groups.find(g=>g.kind===sideGroup.kind&&g.id===sideGroup.id);
 const sideGroupName=selectedSideGroup?groupName(selectedSideGroup):lt(sideGroup.kind==='announcement'?'频道公告':'公共客厅');
 const activeVoice=channelGroups.data.groups.find(g=>g.kind==='text'&&g.id===voiceGroup);
 const activeVoiceName=activeVoice?groupName(activeVoice):lt('公共客厅');
 const robotTargetRoom=room&&modal==='robots'?{
  ...room,
  defaultName:channelGroups.data.groups.find(group=>group.kind==='text'&&!group.id&&group.customName)?.name,
  groups:channelGroups.data.groups.filter(group=>group.kind==='text'&&group.id&&group.allowed!==false).map(({id,name})=>({id,name})),
 }:null;
 const friendPage=modern&&workspace==='friends';
 const showHomeFriends=modern&&workspace==='home';
 const currentTour:TourPage=friendPage?'friends':room&&!showHomeFriends?'channels':'home';
 const tourReady=startupAccount==='ready'&&!!user&&!modal&&!tourPage&&!echoOpen;
 useEffect(()=>{
  if(!tourReady||seenTours.current.has(currentTour))return;
  let visited:TourPage[]=[];
  try{visited=localStorage.getItem(tourSeen)?tourPages:tourPages.filter(page=>localStorage.getItem(tourPageKey(page)))}catch{}
  const show=()=>{
   seenTours.current.add(currentTour);
   try{localStorage.setItem(tourPageKey(currentTour),'1')}catch{}
   setTourPage(currentTour);
  };
  const claim=window.tongpin?.claimWelcomeTour;
  if(!claim){if(!visited.includes(currentTour))show();return}
  let pending=tourClaims.current.get(currentTour);
  if(!pending){pending=claim({page:currentTour,visited});tourClaims.current.set(currentTour,pending)}
  let active=true;
  void pending.then(result=>{
   if(!active)return;
   if(result.show)show();else seenTours.current.add(currentTour);
  }).catch(()=>tourClaims.current.delete(currentTour));
  return()=>{active=false};
 },[tourReady,currentTour]);
 const homePage=showHomeFriends&&!!room;
 const showRoomContent=!friendPage&&!homePage;
 const showGroupPane=modern&&workspace==='channels'&&!!room&&groupSupported;
 const showRoster=showGroupPane&&sidePane==='members';
 const rosterPeers=showRoster?new Map(peers.map(peer=>[peer.id,peer])):null;
 const showGroupChat=showGroupPane&&sidePane==='chat';
 const showGroupDirectory=showGroupPane&&sidePane==='groups';
 const showingAnnouncement=showGroupChat&&sideGroup.kind==='announcement';
 const showLegacyChat=!!room&&(!modern||!groupSupported&&showRoomContent&&chatOpen);
 const showTextChat=modern&&groupSupported?showGroupChat&&sideGroup.kind==='text':chatOpen;
 const section:GroupTarget=sideGroup.kind==='announcement'&&(showGroupChat||showGroupDirectory&&paneBeforeGroups.current==='chat')?sideGroup:{kind:'text',id:voiceGroup===TEXT_ONLY_GROUP?'':voiceGroup};
 const inlineFriend=friendPage&&!floatingFriendChat?shownChatFriend:null;
 const activeRoomName=friendPage?(inlineFriend?.name||lt('我的好友')):homePage?lt('我的客厅'):room?.name||lt("我的客厅");
 const savedByChannel=new Map(savedWorkspace.map(row=>[workspaceKey(row.code,row.id),row]));
 async function openInboxEntry(item:InboxEntry){
  const request=++jumpRequest.current;activeJump.current=request;
  try{
   if(joining.current||switchingSaved.current)throw Error(lt('正在进入频道，请稍后再试'));
   const target=item.saved;
   const current=roomRef.current;
   if(!current||current.code!==item.channel||(!item.saved&&network?.mode==='guest')){
    if(target)await enterSavedChannel(target);
    else{
     const own=homeRooms.find(value=>value.code===item.channel);
     if(!own)throw Error(lt('这个频道已不可访问'));
     await enterSidebarRoom(own);
    }
   }
   const entered=roomRef.current;
   if(!entered||entered.code!==item.channel||activeJump.current!==request)throw Error(lt('这个频道已不可访问'));
   if(item.group){
    const groups=await api('room/groups?'+new URLSearchParams({room:entered.id}));
    if(!groups.groups?.some((group:Group)=>group.kind==='text'&&group.id===item.group&&group.allowed))
     throw Error(lt('这条消息已删除或无法查看'));
   }
   const location={room:entered.id,group:item.group,id:item.message,request};
   setWorkspace('channels');
   setSideGroup({kind:'text',id:item.group});
   setSidePane('chat');setChatOpen(true);
   setInboxLegacyRows(null);setMessageLocation(location);
  }finally{if(activeJump.current===request)activeJump.current=0}
 }
 useEffect(()=>{
  if(groupSupported||!messageLocation||room?.id!==messageLocation.room)return;
  const {id,room:channel,group}=messageLocation;
  let live=true;
  const container=()=>document.querySelector('.workspace-legacy-chat .chat-content');
  const frame=requestAnimationFrame(()=>{
   if(revealChatMessage(container(),id))return;
   void api('room/history?'+new URLSearchParams({room:channel,group,before:String(id+1),limit:'30'})).then(result=>{
    if(!live)return;
    if(!result.messages?.some((row:Message)=>row.id===id)){notify(lt('这条消息已删除或无法查看'));return}
    setInboxLegacyRows(result.messages);
   }).catch(error=>{if(live)notify(error.message)});
  });
  return()=>{live=false;cancelAnimationFrame(frame)};
 },[messageLocation,groupSupported,room?.id]);
 useEffect(()=>{
  if(!messageLocation||!inboxLegacyRows)return;
  const frame=requestAnimationFrame(()=>revealChatMessage(document.querySelector('.workspace-legacy-chat .chat-content'),messageLocation.id));
  return()=>cancelAnimationFrame(frame);
 },[inboxLegacyRows,messageLocation]);
 const historyView:DesktopView={
  workspace,channel:workspace==='channels'?room?.code||'':'',local:workspace!=='channels'||network?.mode!=='guest',
  group:workspace==='channels'?voiceGroup:'',tab:workspace==='channels'&&tab==='watch'?'watch':'voice',
  pane:workspace==='channels'?(groupSupported?sidePane:chatOpen?'chat':'closed'):'closed',
  side:workspace==='channels'&&sidePane==='chat'?sideGroup:{kind:'text',id:''},
  friend:workspace==='friends'&&friendChatOpen&&!floatingFriendChat?chatFriend?.key||'':'',
  directory:workspace==='friends'?friendDirectory:'friends',
 };
 const desktopHistory=useDesktopHistory(historyView,chrome.available&&startupAccount==='ready',async entry=>{
  if(entry.workspace==='channels'&&entry.channel){
   if(roomRef.current?.code!==entry.channel||(entry.local!==(network?.mode!=='guest'))){
    const candidate=entry.local?homeRooms.find(value=>value.code===entry.channel):null;
    if(candidate)await enterSidebarRoom(candidate);
    else{
     const saved=savedWorkspace.find(value=>value.code===entry.channel&&value.state!=='deleted');
     if(!saved)throw Error(lt('这个频道已不可访问'));
     await enterSavedChannel(saved.id);
    }
   }
   const active=roomRef.current;
   if(!active||active.code!==entry.channel)throw Error(lt('这个频道已不可访问'));
   if(voiceGroupRef.current!==entry.group)await enter(active,entry.group);
   if(entry.pane==='groups')paneBeforeGroups.current='closed';
   setSideGroup(entry.side);setSidePane(entry.pane);setChatOpen(entry.pane==='chat');
  }
  if(entry.workspace==='friends'){
   const friend=friends?.contacts?.find((value:any)=>value.key===entry.friend);
   if(friend)openFriendChat(friend);
   else setFriendChatOpen(false);
   setFriendDirectory(entry.directory);
  }
  setMessageLocation(undefined);setInboxLegacyRows(null);
  setWorkspace(entry.workspace);setTab(entry.tab);
 },notify);
 const companionChoices:CompanionChannelChoice[]=[];
 const workspaceRows:WorkspaceChannel[]=modern?sidebarRooms.map(channel=>{
  const current=isCurrentRoom(channel),own=ownsSidebarRoom(channel);
  const key=workspaceKey(channel.code,channel.id),saved=savedByChannel.get(key);
  const reachability=remoteHost&&remoteHost.address===network?.remoteAddress?remoteHost.availability:undefined;
  let availability:ChannelAvailability={state:'checking'};
  if(channel.status==='paused')availability={state:'paused'};
  else if(channel._local)availability=channel.localAvailability||(channel.network_mode==='p2p'?homeP2P:undefined)||homeHost||saved||availability;
  else if(saved&&['deleted','paused','online'].includes(saved.state))availability=saved;
  else if(reachability?.state==='online')availability=reachability;
  else availability=saved||reachability||availability;
  if(chrome.companion)companionChoices.push({
   key,name:channel.name,detail:lt(own?'我创建的频道':'已加入频道'),selected:current,
   disabled:availability.state==='deleted'||availability.state==='paused',
   onJoin:async()=>{setWorkspace('channels');if(!current||textOnly)await enterSidebarRoom(channel)},
  });
  return {
   key,name:channel.name,membership:own?'owner':'joined',avatar:channel.avatar,online:channel.online??saved?.online,memberCount:channel.memberCount??saved?.memberCount,unread:channel.unread??saved?.unread,selected:current,loading:joiningRoom===channel.id,availability,disabled:availability.state==='deleted',
   detail:[lt(current?'当前频道':own?'我创建的频道':'已加入频道'),availability.state==='online'&&lt(channel._local?'到本机房主服务的延迟':'到频道服务器的延迟')].filter(Boolean).join(' · '),
   onOpen:()=>{setWorkspace('channels');if(!current||textOnly){if(channel._local&&own&&channel.network_mode==='p2p'&&channel.status!=='paused'&&!current)pickP2PFor(channel,true);else run(()=>enterSidebarRoom(channel))}},
   actions:[
    {label:lt('标记为已读'),action:()=>channelMembership(channel,'read')},
    ...(current?[{label:lt('邀请其他人'),action:()=>setModal('invite')}]:[]),
    ...(channel._local&&own&&channel.network_mode==='p2p'?[{label:lt('选择 P2P 线路'),action:()=>pickP2PFor(channel,false)}]:[]),
    ...own?[{label:lt('管理频道'),action:()=>{setManaged(channel);setModal('manage')}},{label:lt('删除频道'),danger:true,action:()=>{setManaged(channel);setModal('delete')}}]:[
     {label:lt('退出频道'),danger:true,action:()=>setMembershipExit({name:channel.name,confirm:()=>channelMembership(channel,'leave')})},
    ],
   ],
  };
 }):[];
 for(const row of savedWorkspace){
  const key=workspaceKey(row.code,row.id);
  if(workspaceRows.some(channel=>channel.key===key))continue;
  if(chrome.companion)companionChoices.push({
   key,name:row.note||row.name,detail:lt(row.membership?'已加入频道':'已保存频道'),disabled:row.state==='deleted'||row.state==='paused',
   onJoin:()=>enterSavedChannel(row.id),
  });
  workspaceRows.push({
   key,name:row.note||row.name,membership:row.membership?'joined':undefined,saved:true,online:row.online,memberCount:row.memberCount,unread:row.unread,loading:joiningRoom===row.id,disabled:row.state==='deleted',
   detail:lt(row.state==='online'?'到频道服务器的延迟':'已保存频道'),availability:row,
   onOpen:()=>run(()=>enterSavedChannel(row.id)),
   actions:[
    {label:lt('标记为已读'),action:()=>manageSaved(row,'read')},
    {label:lt('备注和管理'),action:()=>setSavedEdit({row,note:row.note||'',invite:''})},
    ...(row.membership?[{label:lt('退出频道'),danger:true,action:()=>setMembershipExit({name:row.name,confirm:()=>manageSaved(row,'leave')})}]:
     [{label:lt('取消保存此频道'),danger:true,action:async()=>setSavedWorkspace((await window.tongpin!.savedRemove({id:row.id})).channels)}]),
   ],
  });
 }
 const directoryProps={
  account,preferences,channels:workspaceRows,friends:friends?.contacts||[],chatKey:inlineFriend?.key,
  chatEnabled:!!friends?.chatVersion&&!friends.error,callEnabled:friends?.callVersion===1&&!friends.error,callBusy:friendCalls.busy||!!friendCalls.snapshot,
  linked:!!friends?.configured,friendReady:!!friends,friendManaged:false,friendError:!!friends?.error,refreshing:workspaceRefreshing,
  onChat:openFriendChat,onCall:(friend:WorkspaceFriend)=>void friendCalls.call(friend),onVisit:(friend:WorkspaceFriend)=>run(()=>joinFriend(friend.key)),
  onFriendSettings:()=>account?setModal('friends'):open('auth'),onCreate:()=>open('create'),onAddChannel:()=>open('create',true),onJoin:()=>open('join'),
  onRefresh:()=>{void refreshSaved(true);void reloadRooms().catch(e=>notify(e.message))},
 };
 const voiceSources=room&&!textOnly?[
  ...(mic&&localMicStream&&!chrome.companion?[{id:peerRef.current,stream:localMicStream}]:[]),
  ...peers.flatMap(peer=>peer.id!==peerRef.current&&peer.role!=='robot'&&peer.mic&&!((peer.media_locks||0)&1)&&remotes[peer.id]?.audio?
   [{id:peer.id,stream:remotes[peer.id].audio}]:[]),
 ]:[];
 const companionControls={
  channel:room&&!textOnly?(activeVoice?.id?room.name+' · '+activeVoiceName:room.name):'',
  mic,deaf,self:peerRef.current,peers,skin:companionSkin.skin,weatherKind:weather.state?.current?.kind,weatherEffects:weather.state?.current||undefined,
  micLocked:!!(ownLocks&1)||callAudio,audioLocked:!!(ownLocks&2),
  preferences:chrome.companionPreferences,nativePet:chrome.nativeCompanion,visible:chrome.companionVisible,channels:companionChoices,onMic:()=>run(toggleMic),onAudio:()=>run(toggleDeaf),
  onSkin:()=>{showSkinSetting.current=true;setSettingsTab('companion');setModal('settings');desktopCommand('companion-farewell')},
  onInvite:()=>{open('join');desktopCommand('companion-farewell')},
 };
 const musicSourceID=musicFocus||peers.find(peer=>peer.music)?.id;
 const musicSource=musicSourceID?remotes[musicSourceID]:undefined;
 const companionMusicStream=music?musicStream.current||undefined:
  musicSourceID&&(peers.find(peer=>peer.id===musicSourceID)?.role==='robot'?musicSource?.audio:musicSource?.music)||undefined;
 return <VoiceActivity voices={voiceSources} companion={chrome.companion} companionVisible={chrome.companionVisible}>
 {chrome.available&&!chrome.companion&&<DesktopTitleBar title={activeRoomName} maximized={chrome.maximized} blocked={!!modal||!!tourPage||echoOpen}
   account={account} inbox={desktopInbox} actions={inboxActions()} weather={weather} canBack={desktopHistory.canBack} canForward={desktopHistory.canForward}
   shortcutLayout={captionShortcuts.layout} skin={companionSkin.skin}
   onPetChange={pet=>run(()=>captionShortcuts.save({...captionShortcuts.layout,pet},true))} onShortcut={item=>{
    if(item==='settings'){setSettingsTab('general');open('settings')}
    if(item==='join')open('join');
    if(item==='friends'){
     if(!user){open('friends');return}
     if(modern){setWorkspace('friends');setFriendDirectory('friends');if(!directoryProps.chatEnabled)setFriendChatOpen(false)}
     else setModal('friends');
    }
   }}
  onBack={()=>void desktopHistory.move(-1)} onForward={()=>void desktopHistory.move(1)} onGuide={()=>open('help')} onEntry={openInboxEntry} onError={notify}/>}
 {chrome.available&&!chrome.maximized&&!chrome.companion&&<DesktopResizeHandles/>}
 {tourPage&&<WelcomeTour key={tourPage} page={tourPage} onClose={closeTour}/>}{echoOpen&&<EchoTunnel onClose={()=>setEchoOpen(false)}/>}<WatchApproval enabled={!!user} room={room?.id} session={watch?.session} onPermission={setWatchPermission} onError={notify}/><RemoveFriend onError={notify} onRemoved={key=>{if(chatFriend?.key===key){setChatFriend(null);setFriendChatOpen(false)}}}/><UpdatePanel onMessage={notify}/><ContextMenu onError={notify} resolve={target=>{
 const memberID=target.closest<HTMLElement>('[data-context-member]')?.dataset.contextMember,person=peers.find(p=>p.id===memberID);
 if(person)return{title:person.name,items:[{label:lt('成员设置'),action:()=>{setMember(person);setModal('member')}},{label:lt('调节成员音量'),action:()=>{setMember(person);setModal('member')}},{label:lt('复制用户名'),action:()=>copyText(person.name)}]};
 const channelID=target.closest<HTMLElement>('[data-context-room]')?.dataset.contextRoom,channel=sidebarRooms.find(r=>(r._local?'local:':'remote:')+r.id===channelID);
 if(channel)return{title:channel.name,items:[{label:lt('进入频道'),disabled:isCurrentRoom(channel)&&!textOnly,action:()=>run(()=>enterSidebarRoom(channel))},{label:lt('保存频道'),action:()=>run(()=>saveSidebarRoom(channel))},...(ownsSidebarRoom(channel)?[{label:lt('管理频道'),separator:true,action:()=>{setManaged(channel);setModal('manage')}}]:[]),{label:lt('新增频道'),separator:true,action:()=>open('create')}]};
 const friendID=target.closest<HTMLElement>('[data-context-friend]')?.dataset.contextFriend,friend=friends?.contacts?.find((f:any)=>f.key===friendID);
 if(friend)return{title:friend.name,items:[{label:lt('打开好友聊天'),disabled:!friends?.chatVersion||!!friends?.error,action:()=>openFriendChat(friend,modern&&showHomeFriends)},{label:lt('加入好友房间'),disabled:!friend.online||!friend.room||!!friends?.error,action:()=>run(()=>joinFriend(friend.key))},{label:lt('复制用户名'),action:()=>copyText(friend.name)},{label:lt('删除好友'),danger:true,separator:true,action:()=>requestRemoveFriend(friend)}]};
 if(target.closest('.user-card,.user-bar'))return{items:[{label:lt('我的个人资料'),action:()=>setModal('account')},{label:lt('全局设置'),action:()=>setModal('settings')}]};
 if(target.closest('.message,.friend-chat-window,.attachment,.modal,.announcement-overlay'))return null;
 if(target.closest('[data-channel-area]'))return{title:lt('频道'),items:[{label:lt('新增频道'),action:()=>open('create')},{label:lt('加入房间'),action:()=>open('join')}]};
 return{items:[{label:lt('全局设置'),action:()=>open('settings')},{label:lt('使用指南'),action:()=>open('help')},{label:lt('查看作者'),action:()=>setModal('author')}]};
 }}/>
<div data-startup-account={startupAccount==='ready'?(user?'signed-in':'signed-out'):startupAccount} data-desktop-companion={chrome.companion||undefined} className={'app '+(chrome.available&&!chrome.companion?' has-desktop-caption ':'')+(modern?'modern-workspace'+(showRoster||showLegacyChat?' has-side-pane':'')+(showGroupChat||showGroupDirectory?' has-chat-pane':'')+(showHomeFriends?' has-friends-pane'+(friendsCollapsed?' is-friends-collapsed':''):''):(!chatOpen&&room?'chat-hidden':'')+(!room&&friendsCollapsed?' friends-collapsed':''))}>
  <aside className="sidebar">
   <a className="brand" href="/" aria-label={lt("声栖首页")}><span className="brand-mark"><AudioLines size={25}/></span><strong>{lt("声栖")}<span>SOUND ROOST</span></strong></a>
   {modern?<div className="sidebar-scroll workspace-sidebar-scroll">
    <WorkspaceNavigation view={workspace} friends={directoryProps.friends} onHomeDoubleClick={()=>run(returnHome)} onView={view=>{
     setWorkspace(view);
     if(view==='friends'){
      setFriendDirectory('friends');
      if(!directoryProps.chatEnabled)setFriendChatOpen(false);
     }
    }}/>
    <WorkspaceDirectory category="channels" {...directoryProps}/>
   </div>:<div className="sidebar-scroll" data-channel-area>
   <button className={'nav-item'+(!room?' selected':'')} aria-current={!room?'page':undefined} title={lt("双击返回客厅")} onClick={()=>{if(room)notify(lt("双击“我的客厅”返回，避免误退出"))}} onDoubleClick={()=>run(returnHome)}><Home size={18}/> {lt(" 我的客厅 ")}{!room&&<span className="nav-dot"/>}</button>
   <div className="side-label" data-channel-area>{lt("我的房间")}<button aria-label={lt("创建房间")} onClick={()=>open('create',desktop)}><Plus size={16}/></button></div>
   <div className="room-list" data-channel-area>{sidebarRooms.length?sidebarRooms.map((r,i)=><div className={'room-row'+(isCurrentRoom(r)?' connected':!room&&lastRoomId===r.id?' last-visited':'')} key={(r._local?'local:':'remote:')+r.id} data-context-room={(r._local?'local:':'remote:')+r.id}><button aria-current={isCurrentRoom(r)?'page':undefined} disabled={joiningRoom===r.id} aria-busy={joiningRoom===r.id} className={'room-item '+(isCurrentRoom(r)?'active':'')} onClick={()=>run(()=>enterSidebarRoom(r))}><span className={'room-icon '+palettes[i%6]}>{joiningRoom===r.id?<LoadingRing size={20}/>:r.avatar?<img className="channel-avatar" src={r.avatar} alt=""/>:i%2?<Clapperboard size={18}/>:<Hash size={19}/>}</span><span>{r.name}<small className={r.status==='paused'?'room-paused':'room-active'}>{r.status==='paused'?lt("● 已停止"):desktop&&network?.mode==='host'&&!network?.running?lt("● 服务未运行"):lt("● 已启用")} · {r.network_mode==='p2p'?lt("P2P 异地"):r.network_mode==='lan'?lt("局域网"):lt("端口映射")}{r.online?' · '+r.online+lt("人"):''}</small></span></button><button className="room-save" aria-label={lt("保存频道 ")+r.name} title={lt("保存到左边，下次直接连接")} onClick={()=>run(()=>saveSidebarRoom(r))}><BookmarkPlus size={16}/></button>{ownsSidebarRoom(r)&&<button className="room-manage" aria-label={lt("管理频道 ")+r.name} title={lt("停止、恢复或删除频道")} onClick={()=>{setManaged(r);setModal('manage')}}><MoreHorizontal size={17}/></button>}</div>):<div className="rooms-empty"><span className="empty-lines"><span/><span/><span/></span><p>{lt("给相聚留一个位置")}</p><small>{lt("创建你的第一个房间")}</small></div>}</div>

   {(desktop||web)&&user&&<FriendRoomInbox state={friends} onState={setFriends} onJoin={joinApprovedFriend} onError={notify}/>}
   {desktop&&user&&<SavedChannels onCreate={()=>open('create')} account={(user as any).localId||user.id} onError={notify} onConnect={async id=>{await leave().catch(()=>{});const info=await window.tongpin!.savedConnect({id});setNetwork(info);const current=await api('auth/me');setUser(current.user);const joined=await api('rooms/join',{code:info.code});await reloadRooms();await enter(joined.room)}}/>}
   {(desktop||web)&&user&&<section className="sidebar-friends"><div className="side-label">{lt('好友消息')}{friends?.contacts?.some((f:any)=>f.unread>0)&&<i className="friend-heading-dot" aria-label={lt('有未读消息')}/>}<button aria-label={lt('添加好友')} title={lt(friends?.configured&&!friends.error?'添加好友':'请先连接主服务器以开通好友功能')} disabled={!friends?.configured||!!friends.error} onClick={()=>setModal('friends')}><UserPlus size={16}/></button></div>{friends?.contacts?.filter((f:any)=>f.state==='accepted').map((friend:any)=><button key={friend.key} data-friend-chat-trigger data-context-friend={friend.key} className={'sidebar-friend'+(friendChatOpen&&chatFriend?.key===friend.key?' active':'')} disabled={!friends?.chatVersion||!!friends.error} title={lt(friends?.chatVersion?'好友私聊':'主服务器需要升级以支持好友聊天')} onClick={()=>openFriendChat(friend)}><span className="avatar lavender">{friend.name.slice(0,1)}<i className={friend.online?'online':''}/></span><strong>{friend.name}</strong>{friend.unread>0&&<b className="friend-unread" aria-label={lt('{0} 条未读消息',friend.unread)}>{friend.unread>99?'99+':friend.unread}</b>}</button>)}{!friends?.contacts?.some((f:any)=>f.state==='accepted')&&<small className="sidebar-friend-empty">{lt('添加朋友后，在这里开始私聊。')}</small>}</section>}
   <div className="side-actions" data-tour-rooms><button onClick={()=>open('create')}><Plus size={17}/> {lt(" 创建房间")}</button><button onClick={()=>open('join')}><LinkIcon size={16}/> {lt(" 加入房间")}</button></div>

   </div>}<div className="side-bottom">{desktop&&user&&<button className="robot-library-entry" onClick={()=>setModal('robots')}>{lt("♬ 机器人库")}</button>}{!chrome.available&&<button className="help" onClick={()=>setModal('help')}><HelpCircle size={16}/> {lt(" 使用指南")}<ArrowUpRight size={14}/></button>}<div className="profile">{user?<AvatarEditor compact trigger={<Avatar src={user.avatar} name={user.name} color="lavender"/>} hasAvatar={!!user.avatar} onSaved={value=>{setUser(value);notify(lt("头像已更新"))}} onError={notify}/>:<button aria-label={lt("登录并设置头像")} onClick={()=>open('auth')}><Avatar name={lt("你")} color="lavender"/></button>}<div><button className="profile-name" disabled={startupAccount==='loading'} onClick={()=>user?setModal('account'):open('auth')}>{user?.name||lt(startupAccount==='loading'?'正在加载账号…':'嗨，新朋友')}</button>{chrome.available&&user?<ActivitySelector model={activity} onError={notify}/>:<small><i/>{user?lt("在线 · 随时可聊"):startupAccount==='loading'?'':lt("登录，开启你的空间")}</small>}</div><button aria-label={user?lt("账号与设置"):lt("登录或注册")} onClick={()=>user?setModal('account'):open('auth')}>{user?<Settings size={18}/>:<ArrowRight size={18}/>}</button></div></div>
  </aside>
  <main className="main">
   <header className="topbar"><div>{modern?<button type="button" className="breadcrumb breadcrumb-home" onClick={()=>setWorkspace('home')} onDoubleClick={()=>run(returnHome)}>{lt("我的小世界")}</button>:<span className="breadcrumb">{lt("我的小世界")}</span>}<span className="slash">/</span><span>{activeRoomName}</span></div>
    <div className="top-right">
     <div className="topbar-utilities">
      {!room&&<button type="button" className="topbar-action" aria-label={lt("查看作者")} onClick={()=>setModal('author')}><Info size={15}/><span>{lt("查看作者")}</span></button>}
      {desktop&&<button type="button" className="topbar-action topbar-network" aria-label={network?.serverHosted?lt("服务器连接"):network?.mode==='guest'?lt("房主连接"):lt("开房与网络")} onClick={()=>run(showNetwork)}><Monitor size={15}/><span>{network?.serverHosted?lt("服务器连接"):network?.mode==='guest'?lt("房主连接"):lt("开房与网络")}</span></button>}
     </div>
     <span className="quiet-label"><i/> {lt(" 让连接，简单一点")}</span>
     {!user&&<button className="button small" onClick={()=>{setAuthMode('login');setModal('auth')}}>{lt("登录 / 注册 ")}<ArrowUpRight size={14}/></button>}
     <button type="button" className="icon-btn topbar-settings" data-tour-settings aria-label={lt("打开设置")} onClick={()=>setModal('settings')}><Settings size={17}/></button>
    </div>
   </header>
   {friendPage&&<section className={'workspace-focus-pane friends-focus-pane'+(inlineFriend?' has-conversation':'')}>
    <div className="workspace-conversation">
    {inlineFriend&&user?<FriendChat key={account+':'+inlineFriend.key} friend={inlineFriend} account={account} inline open onClose={()=>setFriendChatOpen(false)} onCall={()=>void friendCalls.call(inlineFriend)} callDisabled={!inlineFriend.online||friends?.callVersion!==1||!!friends?.error||friendCalls.busy||!!friendCalls.snapshot} onError={notify}/>:
     <div className="workspace-intro"><span className="workspace-intro-icon"><Users size={30}/></span><small>TONGPIN CONTACTS</small><h1>{lt('我的好友')}</h1><p>{lt('选择好友开始私聊，也可以切换到频道页签查找频道。')}</p><button className="button" onClick={directoryProps.onFriendSettings}><UserPlus size={17}/>{lt('添加好友')}</button></div>}
    </div>
    <aside className="workspace-friend-directory" aria-label={lt('好友与频道')}>
     <div className="workspace-directory-tabs" role="group" aria-label={lt('好友与频道')}>
      <button type="button" aria-pressed={friendDirectory==='friends'} onClick={()=>setFriendDirectory('friends')}><Users size={15}/>{lt('好友')}</button>
      <button type="button" aria-pressed={friendDirectory==='channels'} onClick={()=>setFriendDirectory('channels')}><Hash size={15}/>{lt('频道')}</button>
     </div>
     <WorkspaceDirectory category={friendDirectory} {...directoryProps} alwaysSearch/>
    </aside>
   </section>}
   {homePage&&<section className="workspace-focus-pane"><div className="workspace-intro"><span className="workspace-intro-icon"><Home size={30}/></span><small>SOUND ROOST</small><h1>{lt('我的客厅')}</h1><p>{lt(textOnly?'正在浏览「{0}」。':'语音仍连接在「{0}」。',activeVoice&&(activeVoice.id||activeVoice.customName)?room!.name+' / '+activeVoiceName:room!.name)}</p><button className="button" onClick={()=>setWorkspace('channels')}><Headphones size={17}/>{lt('回到当前频道')}</button></div></section>}
   <div className="workspace-room-main" hidden={!showRoomContent}>
   <div className="room-heading"><div><div className="eyebrow"><span/>{room&&modern?(lt(textOnly?'正在浏览频道':'当前房间')+(textOnly?'':' · '+activeVoiceName)):room?lt("你的专属线上客厅"):lt("美好时光，一起度过")}</div><h1>{room?.avatar&&<img className="room-heading-avatar" src={room.avatar} alt=""/>}{room?room.name:<>{lt("今天也一起，")}<em>{lt("待一会儿。")}</em></>}</h1><p>{room?room.topic:lt("开个房间，让声音、画面和快乐，在这里相遇。")}</p></div><div className="room-heading-actions">{room&&<ChannelAnnouncement key={room.id} room={room} account={(user as any)?.localId||user?.id||''} onError={notify} muted={muteRoom||!showRoomContent} onQuote={showGroupPane?quoteAnnouncement:undefined}/>}{room&&<button className="button outline" aria-label={lt("打开成员列表")} aria-expanded={modern&&groupSupported?showRoster:undefined} onClick={()=>modern&&groupSupported?setSidePane(v=>v==='members'?'closed':'members'):setModal('members')}><Users size={16}/>{lt("成员 ")}{rooms.find(r=>r.id===room.id)?.online??peers.length}</button>}{room&&secureControls&&(owner||myRole==='admin')&&<button className="button outline" aria-label={lt("频道设置")} onClick={()=>{setEditName(room.name);setEditTopic(room.topic);setEditCapacity(String(room.max_members));setModal('editRoom')}}><Settings size={16}/>{lt("频道设置")}</button>}{room?<button className="button outline invite" onClick={()=>setModal('invite')}><Users size={16}/>{lt("邀请朋友")}<Plus size={15}/></button>:<button type="button" className="home-join" onClick={()=>open('join')}><span className="home-join-icon"><Users size={17}/></span><span>{lt("加入朋友的房间")}</span><ArrowRight className="home-join-arrow" size={16}/></button>}</div></div>
   {showGroupPane&&<ChannelRoomStrip key={room?.id} data={channelGroups.data} onMutate={channelGroups.mutate} selection={section} voice={voiceGroup} muted={muteRoom} joining={!!joiningRoom} expanded={showGroupDirectory} onSelect={selectSection} onBrowse={toggleGroupDirectory} dragged={showRoster?draggedMember:null} onDropMember={group=>{if(draggedMember)run(()=>moveRoomMember(draggedMember,group));setDraggedMember(null)}}/>}
   <div className="modebar"><div className="tabs"><button className={tab==='voice'?'active':''} onClick={()=>textOnly?selectSection({kind:'text',id:'',name:lt('公共客厅'),count:0}):setTab('voice')}><Headphones size={16}/>{lt("语音客厅")}{room&&<span>{peers.length}</span>}{sharingCount>0&&<span className="tab-activity-bubble" role="status">{sharingCount}{lt(" 人共享")}</span>}</button><button className={tab==='watch'?'active':''} onClick={showWatch}><Clapperboard size={16}/>{lt("一起看")}{watchingCount>0&&<span className="tab-activity-bubble" role="status">{watchingCount}{lt(" 人观看")}</span>}</button></div>{room&&<button className="icon-btn toggle-chat" aria-label={lt(showTextChat?'收起聊天':'打开聊天')} aria-expanded={showTextChat} onClick={toggleRoomChat}><MessageCircle size={18}/>{modern&&<><span>{lt('文字聊天')}</span>{!muteRoom&&!showTextChat&&<Unread count={activeVoice?.count}/>}</>}</button>}</div>
   {modern&&room&&!groupSupported&&<p className="workspace-host-compat" role="status"><Info size={15}/>{lt(network?.serverHosted?'此频道的服务端版本较旧。将开房的 Windows 服务端升级到声栖 1.9.1 后，重新进入即可使用频道内房间。':'此频道的房主版本较旧。请让房主升级到声栖 1.9.1 后再进入频道。')}</p>}
   <div className="stage-wrapper">
    <RoomMusicPlayer companion={chrome.companion?companionControls:undefined} companionStream={chrome.companion?companionMusicStream:undefined}
     getEngine={()=>rtc.current} room={voiceGroup&&voiceGroup!==TEXT_ONLY_GROUP?voiceGroup:room?.id||''} focus={musicFocus} music={music} peers={peers} volume={musicVolume} onVolume={value=>channelAudio.change({musicVolume:value})} onStop={()=>run(stopMusic)} onError={notify}/>

    {tab==='watch'&&showRoomContent?<section className={'watch-stage'+(watch?' has-watch':'')}>
     {watch?<><div className="watch-title"><span><i/>{watch.title}</span>{(watch.owner||watch.controller)===user?.id&&<button className="watch-end" onClick={()=>run(endWatch)}><X size={15}/>{lt("结束一起看")}</button>}{(watch.owner||watch.controller)===user?.id&&<button onClick={()=>{setVideoUrl(watch.url);setVideoTitle(watch.title);setWatchSources(Object.fromEntries((watch.sources||[]).map(source=>[source.quality,source.url])));setModal('watch')}}>{lt("更换视频 ")}<ArrowRight size={14}/></button>}</div>{watch.provider==='bilibili'?<BilibiliWatch key={watch.session} watch={watch} offset={clockOffset.current} owner={(watch.owner||watch.controller)===user?.id} onControl={controlBilibili} onError={notify}/>:<MediaFrame kind="player" quality={watchQuality} options={[]} onQuality={value=>{applying.current=performance.now()+1500;setWatchQuality(value)}} label={lt("视频清晰度")} note={watch.sources?.length?lt("切换清晰度保留播放进度"):lt("视频独立加载 · 播放进度同步")}><WatchVideo group={voiceGroup===TEXT_ONLY_GROUP?'':voiceGroup} getNetworkHealth={()=>watchNetworkSample(rtc.current,performance.now(),{localHost:network?.mode==='host'})} onBufferingState={value=>{const changed=watchBuffering.current!==value;watchBuffering.current=value;if(changed)queueMicrotask(()=>{void publishWatch().catch(()=>{})})}} networkLatency={latency} onControlPending={value=>{watchLocalControl.current=value}} room={room?.id} session={watch.session} sourceId={watch.sourceId} videoRef={videoRef} onQualityState={value=>{watchLocalSwitch.current=value}} sources={watch.sources} onFailure={error=>watchFallback(error,watch.url)} muted={watchAudio.muted} key={(watch.session||watch.url)+':'+watchReload} url={watch.url} watch={watch} offset={clockOffset.current} owner={(watch.owner||watch.controller)===user?.id} granted={!!(watchPermission?.session===watch.session&&watchPermission.granted)} onRequest={(kind,seconds,onDeferred)=>requestWatchControl(kind,seconds,onDeferred).catch(e=>{notify(e.message);return false})} audio={watchAudio} onBlocked={()=>setAudioBlocked(true)} playsInline onVolumeChange={event=>watchAudio.onVolumeChange(event.currentTarget)}/></MediaFrame>}<div className="watch-meta"><span><Radio size={15}/> {watch.owner_name||watch.controller_name||lt("房间成员")}{watch.provider==='bilibili'?lt(' · B 站官方播放器'):lt(" · 发起人控制，其他成员可申请")}</span><span>{peers.length} {lt(" 人在房间")}</span></div></>:<div className="watch-empty"><div className="cinema-art"><Clapperboard size={55}/><span>▶</span><i>✦</i></div><span className="pill">{lt("快乐值得同时发生")}</span><h2>{lt("好看的，想和你一起看。")}</h2><p>{lt("同步播放，默契暂停。")}<br/>{lt("就算隔着屏幕，也能坐在彼此身边。")}</p><button className="button" onClick={()=>room?setModal('watch'):open('create')}><Plus size={17}/>{lt("开启一起看")}</button><small>{lt('选择有权共享的本地视频、网页或视频直链')}</small></div>}
    </section>:<section className={'voice-stage '+(!room?'welcome-stage':'')}>
     <div className="stage-top"><span className={'live-pill '+(room?'connected':'')}><i/>{room?lt(textOnly?'正在浏览频道':'房间已连接'):lt("相聚，随时开始")}</span>{textOnly?<button className="button small outline" onClick={()=>room&&run(()=>enter(room,''))}><Headphones size={15}/>{lt('加入语音客厅')}</button>:<span>{room?peers.length+' / '+(room.max_members||lt("不限"))+lt(" 人"):lt("少一点复杂，多一点陪伴")}</span>}</div>
     {textOnly?<div className="participants workspace-voice-preview"><Headphones size={38}/><h3>{lt('尚未加入语音')}</h3><p>{lt('选择上方的聊天房间即可通话或观看屏幕共享。')}</p></div>:mediaTiles.length?<MediaWall items={mediaTiles} members={mediaMembers} onQuality={wallQuality} onMember={showMember} getShareVolume={sharedVolume} onShareVolume={changeSharedVolume}/>:room?<div className="participants">{peers.map((p,i)=><div key={p.id} className={'person '+((p.id===peerRef.current?mic:p.mic)&&!((p.media_locks||0)&1)?'mic-enabled':'')}><span className={'peer-latency '+((peerMetrics[p.id]?.latency??p.latency??latency??0)>180?'slow':'')} title={peerMetrics[p.id]?.direct?lt(network?.serverHosted?'频道由服务器托管；声音和画面与此成员直接传输':'你与该成员的 P2P 往返延迟'):lt("该成员到频道服务器的往返延迟")}>{peerMetrics[p.id]?.direct?lt('媒体直连'):lt('到服务器')} · {(p.id===peerRef.current?latency:peerMetrics[p.id]?.direct?peerMetrics[p.id].latency:p.latency)??'—'} ms</span><button className={'avatar-orbit member-avatar'+(memberCamera(p)?' camera-on':'')} data-context-member={p.id} aria-label={lt("成员设置 ")+p.name} onClick={()=>{setMember(p);setModal('member')}}>{memberCamera(p)?<StreamVideo stream={memberCamera(p)!} label={p.id===peerRef.current?lt("我的摄像头"):p.name+lt("的摄像头")} local={p.id===peerRef.current}/>:<Avatar src={p.avatar} name={p.name} color={palettes[i%6]} large/>}<span className="mic-status"><MicrophoneIcon peer={p.id} enabled={!!(p.id===peerRef.current?mic:p.mic)&&!((p.media_locks||0)&1)} size={13}/></span></button><strong>{p.name}{p.id===peerRef.current&&<small>{lt("你")}</small>}<button className="member-more" data-context-member={p.id} aria-label={lt("更多成员操作 ")+p.name} onClick={()=>{setMember(p);setModal('member')}}><MoreHorizontal size={14}/></button></strong><small className={'role-badge '+p.role}>{roleName(p.role)}</small><span>{p.mic?lt("麦克风已开启"):lt("麦克风已关闭")}</span>{!!p.music&&<span className="music-person"><Music2 size={12}/>{musicLabel(p.music_source)||lt("一起听")}</span>}</div>)}{peers.length<2&&<button className="invite-person" onClick={()=>setModal('invite')}><span><Plus size={25}/></span><strong>{lt("给朋友留个位置")}</strong><small>{lt("复制频道码，邀请加入")}</small></button>}</div>:<div className="welcome-content"><div className="orbit-art"><span className="orbit orbit-one"/><span className="orbit orbit-two"/><div className="floating-avatar art-left"><Headphones size={37}/><span>✦</span></div><div className="floating-avatar art-center"><span className="face"><i/><i/><b/></span><span className="sound"><i/><i/><i/><i/></span></div><div className="floating-avatar art-right"><MessageCircle size={34}/><span>{lt("嗨！")}</span></div><i className="spark s1">✦</i><i className="spark s2">✳</i><i className="spark s3">·</i></div><h2>{lt("好朋友，随时在。")}</h2><p>{lt("游戏开黑、分享屏幕，或只是挂着语音。")}<br/>{lt("这里有你们舒服的相处方式。")}</p><button className="button hero-button" onClick={()=>open('create')}><Plus size={18}/>{lt("创建一个房间")}<ArrowRight size={17}/></button><span className="welcome-footnote">{lt("一个房间，装下你们的小日常")}</span></div>}
     {room&&<div className="stage-foot"><span><ShieldCheck size={14}/>{desktop?((network?.serverHosted?lt('服务器频道')+' · ':'')+(Object.values(peerMetrics).some(p=>p.direct)?lt('媒体优先直连 · 加密传输'):lt('服务器中转 · TLS 加密'))):lt('WebRTC 加密传输')}</span><span>{screen?lt("正在共享 · ")+quality+'p / 30fps':lt("舒服地聊，安心地待")}</span></div>}
    </section>}
    {!room&&<div className="feature-grid"><button onClick={()=>open('create')}><span className="feature-icon lavender"><Headphones size={21}/></span><span><strong>{lt("声音，让距离近一点")}</strong><small>{lt("打开麦克风，就像坐在身边")}</small></span><ArrowUpRight size={17}/></button><button onClick={()=>open('create')}><span className="feature-icon peach"><MonitorUp size={21}/></span><span><strong>{lt("你的屏幕，一起分享")}</strong><small>{lt("分享整个桌面，或一个窗口")}</small></span><ArrowUpRight size={17}/></button></div>}
   </div>
   </div>
   <footer className="callbar" hidden={friendPage&&!room}><div className="connection"><span className={room?'signal-on':'signal-idle'}><Signal size={20}/></span><div><strong>{room?(textOnly?lt('尚未加入语音'):latency!==null?latency+lt(" ms 往返延迟"):lt("语音客厅已就绪")):lt("随时准备连接")}</strong><small title={lt(connection)}>{room?lt(connection):lt("创建房间，故事就开始了")}</small></div></div><div className="call-controls" data-tour-controls><div className="audio-split"><button className={mic?'control enabled':'control'} aria-label={mic?lt("关闭麦克风"):lt("开启麦克风")} title={mic?lt("关闭麦克风"):lt("开启麦克风")} disabled={textOnly||!!(ownLocks&1)} onClick={()=>run(toggleMic)}><MicrophoneIcon peer={peerRef.current} enabled={mic} size={20}/></button><button className="device-chevron" ref={node=>{deviceAnchors.current.input=node}} aria-label={lt("选择麦克风设备")} aria-expanded={deviceMenu==='input'} onClick={()=>{setDeviceMenu(deviceMenu==='input'?'':'input');run(()=>refreshDevices())}}><ChevronUp size={13}/></button></div><div className="audio-split"><button className={'control '+(deaf?'muted':'')} aria-label={deaf?lt("开启声音"):lt("关闭声音")} title={deaf?lt("开启声音"):lt("关闭声音")} disabled={!!(ownLocks&2)} onClick={()=>{if(!room){open('create');return}run(toggleDeaf)}}>{deaf?<VolumeX size={20}/>:<Headphones size={20}/>}</button><button className="device-chevron" ref={node=>{deviceAnchors.current.output=node}} aria-label={lt("选择耳机或扬声器")} aria-expanded={deviceMenu==='output'} onClick={()=>{setDeviceMenu(deviceMenu==='output'?'':'output');run(()=>refreshDevices())}}><ChevronUp size={13}/></button></div><div className="audio-split camera-split"><button className={'control camera-control '+(camera?'enabled':'')} aria-label={camera?lt("关闭摄像头"):lt("开启摄像头")} title={camera?lt("关闭摄像头"):lt("开启摄像头")} disabled={textOnly||cameraBusy||!!(ownLocks&4)} onClick={()=>run(toggleCamera)}>{camera?<Video size={20}/>:<VideoOff size={20}/>}</button><button className="device-chevron" ref={node=>{deviceAnchors.current.camera=node}} aria-label={lt("选择摄像头设备")} aria-expanded={deviceMenu==='camera'} onClick={()=>{setDeviceMenu(deviceMenu==='camera'?'':'camera');run(()=>refreshCameras())}}><ChevronUp size={13}/></button></div><span className="control-separator"/><button className={'control share-control '+(screen?'enabled':'')} disabled={textOnly||!!(ownLocks&8)} onClick={()=>screen?run(stopShare):(room?setModal('share'):open('create'))}><MonitorUp size={19}/><span>{screen?lt("结束共享"):lt("共享屏幕")}</span></button><button className={'control music-control '+(music?'enabled':'')} title={music?lt("停止一起听"):lt("一起听")} disabled={textOnly||!!(ownLocks&16)} onClick={()=>music?run(stopMusic):run(openMusic)}><Music2 size={19}/><span>{music?lt("停止音乐"):lt("一起听")}</span></button>{room&&!textOnly&&<button className="control leave-control" aria-label={lt(modern?"离开语音":"离开房间")} title={lt(modern?"离开语音，保留频道成员身份":"离开房间")} onClick={()=>run(leaveVoice)}><LogOut size={19}/></button>}</div><DevicePopover kind={deviceMenu} anchors={deviceAnchors} onClose={()=>setDeviceMenu('')}>{kind=>(kind==='camera'?<div className="audio-device-menu camera-device-menu" role="dialog" aria-label={lt("摄像头设备")}><div><strong>{lt("选择摄像头")}</strong><button className="icon-btn" aria-label={lt("关闭设备菜单")} onClick={()=>setDeviceMenu('')}><X size={15}/></button></div><select aria-label={lt("摄像头设备")} value={cameraDevice} disabled={cameraBusy} onChange={e=>run(()=>chooseCamera(e.target.value))}><option value="">{lt("系统默认摄像头")}</option>{cameraDevices.map((device,i)=><option key={device.deviceId||i} value={device.deviceId}>{device.label||lt("摄像头 ")+(i+1)}</option>)}{cameraDevice&&!cameraDevices.some(device=>device.deviceId===cameraDevice)&&<option value={cameraDevice}>{lt("上次选择的摄像头（当前不可用）")}</option>}</select><button className="text-button" disabled={cameraBusy} onClick={()=>run(()=>refreshCameras(true))}>{lt("授权并刷新摄像头列表")}</button><small>{lt("未开摄像头时只保存选择；开启后可直接切换，原设备会释放。")}</small></div>:<div className="audio-device-menu" role="dialog" aria-label={kind==='input'?lt("麦克风设备"):lt("耳机与扬声器")}><div><strong>{kind==='input'?lt("选择麦克风"):lt("选择耳机 / 扬声器")}</strong><button className="icon-btn" aria-label={lt("关闭设备菜单")} onClick={()=>setDeviceMenu('')}><X size={15}/></button></div><select aria-label={kind==='input'?lt("麦克风设备"):lt("输出设备")} value={kind==='input'?inputDevice:outputDevice} onChange={e=>run(()=>kind==='input'?chooseInput(e.target.value):chooseOutput(e.target.value))}><option value="">{lt("系统默认设备")}</option>{audioDevices[kind==='input'?'inputs':'outputs'].filter(d=>d.deviceId!=='default').map((d,i)=><option key={d.deviceId||i} value={d.deviceId}>{d.label||(kind==='input'?lt("麦克风 "):lt("输出设备 "))+(i+1)}</option>)}</select><label className="self-volume-control">{kind==='input'?lt("我的麦克风音量"):lt("接收总音量")} · {Math.round((kind==='input'?micVolume:receiveVolume)*100)}%<input aria-label={kind==='input'?lt("我的麦克风音量"):lt("接收总音量")} type="range" min="0" max={kind==='input'?200:100} value={Math.round((kind==='input'?micVolume:receiveVolume)*100)} onChange={e=>kind==='input'?changeMicVolume(Number(e.target.value)/100):changeReceiveVolume(Number(e.target.value)/100)}/><small>{kind==='input'?lt("调整发送给大家的说话音量，回声消除与降噪保持工作。"):lt("统一调整你听到的语音、屏幕、音乐和放映厅，不影响别人。")}</small></label>{kind==='input'&&<label className="noise-selector">{lt("降噪强度")}<select aria-label={lt("麦克风降噪强度")} value={noiseLevel} onChange={e=>run(()=>changeNoise(e.target.value))}><option value="off">{lt("关闭降噪")}</option><option value="low">{lt("轻度")}</option><option value="medium">{lt("标准")}</option><option value="high">{lt("强力")}</option></select><small>{lt("标准档会在本机压低背景噪声和鼠标声。轻声较多时可选轻度。")}</small></label>}<button className="text-button" onClick={()=>run(()=>refreshDevices(true))}>{lt("授权并刷新设备列表")}</button><small>{lt("首次需要浏览器音频权限；设备拔出后可重新选择。")}</small></div>)}</DevicePopover></footer>
  </main>
  <FriendsPanel managed={web} collapsed={friendsCollapsed} onCollapse={collapseFriends} account={(desktop||web)&&user?((user as any).localId||user.id):''} presence={room?{room:room.id,code:room.code,name:room.name,mode:room.network_mode}:null} visible={modern?showHomeFriends:!room&&modal!=='friends'} onChat={friend=>openFriendChat(friend,modern)} onState={setFriends} onJoin={joinFriend} onError={notify}/>
   {modern&&user&&<FriendRoomInbox state={friends} onState={setFriends} onJoin={joinApprovedFriend} onError={notify}/>}
   {modern&&<FriendCallDock control={friendCalls} volume={receiveVolume} output={outputDevice}/>}
   {(showGroupDirectory||showingAnnouncement)&&room&&<aside className="workspace-channel-side workspace-room-directory" id="workspace-room-directory" hidden={!showGroupDirectory} aria-label={lt('频道内房间')}>
    <header className="workspace-chat-header"><span><Layers size={20}/></span><div><small>{room.name}</small><h2>{lt('频道内房间')}</h2></div><button className="icon-btn" aria-label={lt('关闭房间列表')} onClick={toggleGroupDirectory}><X size={18}/></button></header>
    <div className="workspace-room-directory-body"><ChannelGroupPanel key={room.id} name={room.name} data={channelGroups.data} error={channelGroups.error} onMutate={channelGroups.mutate} onSelect={selectSection} selection={section} voice={voiceGroup} joining={!!joiningRoom} muted={muteRoom} embedded/></div>
   </aside>}
   {showGroupChat&&room&&<aside className={'workspace-channel-side'+(sideGroup.kind==='announcement'?' is-announcement':'')} aria-label={lt('频道文字与公告')}>
    {sideGroup.kind==='text'?<ChannelGroupChat key={room.id+':text:'+sideGroup.id} room={room.id} roomName={room.name} group={sideGroup.id} name={sideGroupName} location={messageLocation} peer={peerRef.current} account={account} user={user?.id||''} peers={peers} canMentionAll={canMentionAll} announcementQuote={announcementQuote?.room===room.id?announcementQuote:undefined} onClearAnnouncement={id=>setAnnouncementQuote(value=>value?.id===id?null:value)} onFiles={()=>{setFileGroup(sideGroup.id);setModal('files')}} onHistory={()=>{setFileGroup(sideGroup.id);setModal('history')}} onClose={()=>setSidePane('closed')} onPreview={preview} onContext={fileMenu} onError={notify}/>:
     <><header className="workspace-chat-header workspace-announcement-header"><span><Megaphone size={20}/></span><div><small>{lt('公告组')} · {room.name}</small><h2>{sideGroupName}</h2></div><button className="icon-btn" aria-label={lt('返回房间列表')} title={lt('返回房间列表')} onClick={backToRoomDirectory}><ArrowLeft size={18}/></button></header><AnnouncementArea key={room.id+':announcement:'+sideGroup.id} room={room} group={sideGroup.id} label={sideGroupName} account={account} onError={notify} onQuote={quoteAnnouncement}/></>}
   </aside>}
   {showRoster&&room&&<ChannelRoster key={room.id} room={room.id} load={values=>api('room/members?'+new URLSearchParams({...values,offset:String(values.offset)}))} self={user?.id||''} owner={owner} groups={channelGroups.data.groups} inspect={peer=>!!rosterPeers?.has(peer)} liveMedia={id=>{
    const p=rosterPeers?.get(id);
    if(p)return {mic:p.id===peerRef.current?mic:!!p.mic,audio:p.id===peerRef.current?!deaf&&!(ownLocks&2):!p.deaf,camera:!!p.camera,sharing:!!p.sharing,music:!!p.music};
   }} onInspect={showMember} onChatMember={chatWithMember} onClose={()=>{setDraggedMember(null);setSidePane('closed')}} onMove={moveRoomMember} onDragMember={setDraggedMember} dragged={draggedMember} actions={{
    onRole:(member,role)=>changeMemberRole(member.id,role),
    onModerate:(member,kind,locked)=>moderateChannelUser(member.id,kind,locked),
    volume:(member,kind)=>kind==='voice'&&member.peer?speechVolume(member.peer):channelAudio.level(kind,member.id,member.identity_key),
    volumeMax:(member,kind)=>kind==='voice'&&member.peer?speechMax(member.peer):100,
    onVolume:(member,kind,value)=>setRosterVolume(member.id,kind,value),
   }} onKick={async member=>{
    if(member.role==='robot'&&member.peer)await api('room/kick',{room:room.id,target:member.peer});
    else await api('room/remove-member',{room:room.id,user:member.id});
    window.dispatchEvent(new Event('tongpin-channel-activity'));
   }} onError={notify}/>}
   {modern&&(showRoster||showLegacyChat||showGroupChat||showGroupDirectory||showHomeFriends&&!friendsCollapsed)&&<WorkspacePanelDivider/>}
   {showLegacyChat&&<aside className="chat-panel workspace-legacy-chat"><div className="chat-header"><h2><MessageCircle size={18}/>{lt("文字聊天")}</h2><span>{room?peers.length+lt(" 人"):lt("聊点什么")}</span><button className="icon-btn" aria-label={lt("本服务器文件")} title={lt("本服务器文件")} disabled={!user} onClick={()=>{setFileGroup('');setModal('files')}}><FolderOpen size={17}/></button><button className="icon-btn" aria-label={lt("频道聊天记录")} title={lt("频道聊天记录")} disabled={!user} onClick={()=>{setFileGroup('');setModal('history')}}><Clock size={17}/></button><button className="icon-btn mobile-close" aria-label={lt("关闭聊天")} onClick={()=>setChatOpen(false)}><X size={17}/></button></div><div className="chat-content">{room?<><div className="chat-welcome"><span>#</span><h3>{room.name}{lt("的小角落")}</h3><p>{lt("房间里的聊天，从这里开始。")}</p></div><div className="date-divider"><button onClick={()=>setModal('history')}>{lt("查看更早的聊天记录")}</button></div>{inboxLegacyRows&&<button className="text-button workspace-older inbox-chat-latest" onClick={()=>{setInboxLegacyRows(null);setMessageLocation(undefined)}}>{lt('返回最新消息')}</button>}{(inboxLegacyRows??messages).filter(m=>!profileMessage(m)).map(m=><ChatMessage key={m.id} message={m} own={m.user_id===user?.id} supported={messageRecallSupported} offset={clockOffset.current} onRecall={recallMessage} onError={notify} onPreview={preview} onContext={fileMenu} self={user?.id} quoted={messages.find(value=>value.id===Number((m.data.text.match(/\[#(\d+)\]/)||[])[1]))} onReply={value=>{setReply(value);composerRef.current?.focus()}} onJump={id=>document.querySelector('[data-message-id="'+id+'"]')?.scrollIntoView({behavior:'smooth',block:'center'})}/>)}<div ref={bottom}/></>:<div className="chat-placeholder"><div className="chat-bubbles"><MessageCircle size={35}/><span>···</span></div><h3>{lt("分享点小事吧")}</h3><p>{lt("加入房间后，就能和朋友")}<br/>{lt("畅所欲言了。")}</p><span className="chat-waiting"><i/>{lt("等待一场有趣的聊天")}</span></div>}</div><div className="chat-bottom">{audioBlocked&&<button className="audio-unlock" onClick={()=>{document.querySelectorAll<HTMLAudioElement>('audio[data-remote-audio]').forEach(a=>{void a.play()});if(watch?.playing)void videoRef.current?.play();setAudioBlocked(false)}}><Volume2 size={15}/>{lt("点击启用房间声音")}</button>}<input type="file" hidden multiple ref={fileInput} aria-label={lt("选择要发送的文件")} onChange={e=>{selectChatFiles(e.target.files);e.target.value=''}}/><input type="file" hidden multiple accept="image/*" ref={imageInput} aria-label={lt("选择要发送的图片")} onChange={e=>{selectChatFiles(e.target.files);e.target.value=''}}/><div className="attachment-tools"><button disabled={!room||!!upload} title={lt("发送文件，不设单文件大小限制；需要足够的频道存储空间")} aria-label={lt("发送文件")} onClick={()=>fileInput.current?.click()}><Paperclip size={16}/>{lt("文件")}</button><button disabled={!room||!!upload} aria-label={lt("发送图片")} onClick={()=>imageInput.current?.click()}><ImageIcon size={16}/>{lt("图片")}</button></div>{upload&&<div className={"upload-progress"+(upload.percent===100?" saving":"")} role="status"><span>{upload.name} · {upload.percent===100?lt("正在服务器保存…"):lt("正在上传 · ")+upload.percent+'%'}</span><div className="upload-track" role="progressbar" aria-label={lt("文件上传进度")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={upload.percent}><i style={{width:upload.percent+'%'}}/></div><button aria-label={lt("取消上传")} onClick={()=>uploadAbort.current?.abort()}><X size={14}/></button></div>}<ChatComposer room={room?.id||''} account={(user as any)?.localId||user?.id||''} peers={peers} findMembers={findChannelMembers} input={composerRef} canMentionAll={canMentionAll} imageDraft={legacyImageDraft} onSend={sendLegacyChat} onFiles={value=>void sendFiles(value)} onEmoji={()=>run(openEmoji)} onError={notify} reply={reply} onClearReply={()=>setReply(null)}/><div className="chat-tip"><ShieldCheck size={12}/>{lt("只属于这个房间的日常")}</div></div></aside>}
  <div hidden>{Object.entries(remotes).filter(([id])=>id!==peerRef.current).map(([id,m])=><div key={id}><RemoteAudio output={outputDevice} peer={id} kind="voice" stream={m.audio} boost={speechVolume(id)} volume={receiveVolume*Math.min(1,speechVolume(id))*(peers.find(p=>p.id===id)?.role==='robot'?musicVolume:1)} muted={deaf||callAudio||!!(ownLocks&2)||(peers.find(p=>p.id===id)?.role==='robot'&&!!musicFocus&&musicFocus!==id)} onBlocked={()=>setAudioBlocked(true)}/>{m.system&&<RemoteAudio output={outputDevice} peer={id} kind="screen" stream={m.system} volume={receiveVolume*sharedVolume(id)} muted={deaf||callAudio||!!(ownLocks&2)} onBlocked={()=>setAudioBlocked(true)}/>}{m.music&&<RemoteAudio output={outputDevice} peer={id} kind="music" stream={m.music} volume={receiveVolume*musicVolume*personalVolume(id)} muted={deaf||callAudio||!!(ownLocks&2)||!!musicFocus&&musicFocus!==id} onBlocked={()=>setAudioBlocked(true)}/>}</div>)}</div>
  {(!modern||floatingFriendChat)&&shownChatFriend&&user&&<FriendChat key={account+':'+shownChatFriend.key} friend={shownChatFriend} account={account} open onClose={()=>setFriendChatOpen(false)} onCall={modern?()=>void friendCalls.call(shownChatFriend):undefined} callDisabled={!shownChatFriend.online||friends?.callVersion!==1||!!friends?.error||friendCalls.busy||!!friendCalls.snapshot} onError={notify}/>}
  {membershipExit&&<div className="workspace-dialog-backdrop"><section className="workspace-dialog" role="dialog" aria-modal="true" aria-label={lt('退出频道')}><div className="workspace-dialog-header"><LogOut size={21}/><h2>{lt('退出频道')}</h2><button className="icon-btn" aria-label={lt('关闭')} onClick={()=>setMembershipExit(null)} disabled={busy}><X size={18}/></button></div><p>{lt('确定退出「{0}」？频道会从列表移除，再加入需要邀请码。',membershipExit.name)}</p><footer><button className="button outline small" disabled={busy} onClick={()=>setMembershipExit(null)}>{lt('取消')}</button><button className="button danger-button small" disabled={busy} onClick={()=>run(async()=>{setBusy(true);try{await membershipExit.confirm();setMembershipExit(null)}finally{setBusy(false)}})}>{lt('确认退出')}</button></footer></section></div>}
   {savedEdit&&<div className="workspace-dialog-backdrop"><form className="workspace-dialog" role="dialog" aria-modal="true" aria-label={lt('备注和管理')} onSubmit={e=>{e.preventDefault();run(async()=>{setBusy(true);try{const result=await window.tongpin!.savedUpdate({id:savedEdit.row.id,note:savedEdit.note,...(savedEdit.invite.trim()?{invite:savedEdit.invite.trim()}:{})});setSavedWorkspace(result.channels);setSavedEdit(null);void refreshSaved(true)}finally{setBusy(false)}})}}><div className="workspace-dialog-header"><Settings size={21}/><h2>{savedEdit.row.name}</h2><button type="button" className="icon-btn" aria-label={lt('关闭')} onClick={()=>setSavedEdit(null)} disabled={busy}><X size={18}/></button></div><label>{lt('频道备注')}<input maxLength={100} value={savedEdit.note} onChange={e=>setSavedEdit({...savedEdit,note:e.target.value})}/></label><label>{lt('更新频道入口 ')}<textarea aria-label={lt('新的声栖道邀请码')} value={savedEdit.invite} onChange={e=>setSavedEdit({...savedEdit,invite:e.target.value})}/></label><footer><button type="button" className="button outline small" onClick={()=>setSavedEdit(null)}>{lt('取消')}</button><button className="button small" disabled={busy}>{lt('保存备注和入口')}</button></footer></form></div>}
   {fileContext&&<div className="file-menu-shade" onMouseDown={()=>setFileContext(null)}><div className="file-context-menu" role="menu" aria-label={lt("文件操作")} style={{left:fileContext.x,top:fileContext.y}} onMouseDown={e=>e.stopPropagation()}><DownloadAttachment role="menuitem" file={fileContext.file} onClick={()=>setFileContext(null)}>{lt("下载原文件")}</DownloadAttachment>{chrome.available&&<button role="menuitem" onClick={()=>{attachmentDesktop('reveal',{id:fileContext.file.id,own:fileContext.file.user_id===user?.id?'yes':'no'});setFileContext(null)}}>{lt('打开文件位置')}</button>}<button role="menuitem" disabled={!fileContext.file.canManage||!fileContext.file.available||fileContext.file.relay||fileContext.file.senderSource} onClick={()=>run(()=>changeRetention(fileContext.file))}>{fileContext.file.permanent?lt("改为七天保存"):lt("转为永久保存")}</button><button role="menuitem" disabled={!fileContext.file.available||!fileContext.file.canManage} onClick={()=>run(()=>removeFile(fileContext.file))}>{lt("删除文件")}</button>{fileContext.file.canRecall&&Date.now()<Number(fileContext.file.recallUntil)&&<button role="menuitem" onClick={()=>run(()=>removeFile(fileContext.file,true))}>{lt("撤回文件（三分钟内）")}</button>}<small>{fileContext.file.canManage?lt("删除频道时，永久文件也会一起删除"):lt("仅上传者、房主或管理员可更改期限")}</small><button role="menuitem" onClick={()=>setFileContext(null)}>{lt("关闭菜单")}</button></div></div>}
  {capturePicker.request&&<CaptureSourcePicker request={capturePicker.request}/>}
  {modal&&<div className="modal-overlay" onKeyDown={e=>{if(e.key==='Escape'&&!busy)dismissModal()}} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)dismissModal()}}><section className={'modal '+(modal==='create'?'channel-create-modal':modal==='p2p'?'p2p-settings-modal':modal==='invite'?'invite-modal':modal==='settings'?'settings-modal'+(editingCaption?' is-caption-settings':''):modal==='account'?'account-modal':modal==='channelMemberProfile'&&profileMember?<ChannelMemberProfile key={profileMember.id} member={profileMember} friends={friends} onError={notify} onConfigure={configureFriends}/>:modal==='member'?'member-profile-modal':modal==='share'?'share-modal':modal==='auth'?'auth-modal':modal==='capture'?'capture-modal':modal==='robots'?'wide-modal robot-modal':modal==='members'?'wide-modal members-modal':modal==='imageView'?'wide-modal attachment-viewer-modal':['robots','members','files','history','imageView','cameraView'].includes(modal)?'wide-modal':'')} role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-btn" aria-label={lt("关闭弹窗")} onClick={()=>!busy&&dismissModal()}><X size={20}/></button>
   {channelDialogTabs&&modal==='join'&&<ChannelDialogTabs active="join" disabled={busy} onChange={mode=>open(mode,true)}/>}
   {modal==='recovery'?<><span className="modal-symbol mint"><ShieldCheck size={25}/></span><h2 id="modal-title">{lt("保存你的恢复码。")}</h2><p>{lt("以后可用邮箱和恢复码重置密码。每次使用后都会更换，请妥善保存。")}</p><textarea className="recovery-code" aria-label={lt("账号恢复码")} readOnly value={recoveryCode}/><button className="button full outline" onClick={()=>run(async()=>{await navigator.clipboard.writeText(recoveryCode);notify(lt("恢复码已复制，请保存在安全位置"))})}><Copy size={17}/>{lt("复制恢复码")}</button><small className="modal-hint">{lt("系统只保存恢复码的校验值，关闭此页后无法查看原码。旧账号可在账号设置中生成恢复码。")}</small><button className="button full" onClick={()=>run(finishRecovery)}>{lt("已保存，继续")}<ArrowRight size={17}/></button></>:
   modal==='generateRecovery'?<><h2 id="modal-title">{lt("生成新的恢复码。")}</h2><p>{lt("请验证当前密码。生成后，旧恢复码立即失效。")}</p><form onSubmit={e=>run(()=>generateRecovery(e))}><label>{lt("当前密码")}<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="button full" disabled={busy}>{lt("验证并生成")}</button></form></>:
   modal==='friends'?<FriendsPanel managed={web} initialSettings collapsed={false} onCollapse={collapseFriends} account={(desktop||web)&&user?((user as any).localId||user.id):''} presence={room?{room:room.id,code:room.code,name:room.name,mode:room.network_mode}:null} visible onChat={openFriendChat} onState={setFriends} onJoin={joinFriend} onError={notify}/>:modal==='members'?<MemberPanel members={peers.map(p=>({...p,deaf:p.id===peerRef.current?Number(deaf||!!(ownLocks&2)):p.deaf,music_source:musicLabel(p.music_source)}))} selfId={peerRef.current} getVoiceVolume={speechVolume} getVoiceMax={speechMax} onVoiceVolume={setMemberVolume} getShareVolume={sharedVolume} onShareVolume={setShareVolume} onSelect={person=>{setMember(person);setModal('member')}}/>:modal==='editRoom'?<><h2 id="modal-title">{lt("频道设置")}</h2>{modern&&room&&<div className="workspace-room-setting-actions"><button className="button outline small" onClick={()=>preferences.mute(workspaceKey(room.code,room.id))}><BellOff size={16}/>{lt(muteRoom?'关闭消息免打扰':'消息免打扰')}</button>{groupSupported&&<button className="button outline small" onClick={()=>{setWorkspace('channels');setModal('');requestAnimationFrame(()=>document.querySelector('.channel-group-panel')?.scrollIntoView({block:'nearest'}))}}><Layers size={16}/>{lt('管理频道分组')}</button>}</div>}<ChannelSoundSettings enabled={room?.noticeSounds!==false} onChange={changeRoomSounds} onError={notify}/><RoomAvatarEditor room={room} onSave={changeRoomAvatar} onError={notify}/><p>{lt("房主和管理员可修改名称、简介和人数上限；原邀请码和记录继续保留。")}</p><form onSubmit={editRoom}><label>{lt("房间名称")}<input autoFocus required maxLength={40} value={editName} onChange={e=>setEditName(e.target.value)}/></label><label>{lt("房间简介")}<textarea className="room-topic-input" rows={3} maxLength={100} value={editTopic} onChange={e=>setEditTopic(e.target.value)}/></label><label>{lt("频道人数上限")}<input aria-label={lt("编辑频道人数上限")} type="number" min="0" step="1" required disabled={!roomCapacityEditable} value={editCapacity} onChange={e=>setEditCapacity(e.target.value)}/><small>{roomCapacityEditable?lt("当前在线 {0} 人；0 表示不限。调小不会踢人，新成员需等空位。",peers.length):lt("当前服务器尚未支持修改人数，请更新到 0.15.0 服务端。")}</small></label><button className="button full" disabled={busy}>{lt("保存房间资料")}</button></form></>:modal==='files'?<FileBrowser self={user?.id} key={fileGroup} group={modern&&groupSupported?fileGroup:undefined} room={room?.id} rooms={rooms} localFiles={desktop&&network?.mode!=='guest'} onDelete={removeFile} onRetention={changeRetention} onPreview={preview}/>:modal==='history'?<HistoryBrowser key={fileGroup} group={modern&&groupSupported?fileGroup:undefined} onCleared={value=>{if(!fileGroup)applyHistoryClear(value);window.dispatchEvent(new Event('tongpin-channel-activity'))}} room={room?.id||managed?.id} rooms={rooms} onPreview={preview} onContext={fileMenu}/>:modal==='imageView'&&previewFile?<AttachmentViewer file={previewFile} gallery={previewGallery.length?previewGallery:messages.flatMap(row=>row.data.attachments||[])}/>:modal==='cameraView'?<><h2 id="modal-title">{focusedPeer?.name||lt("摄像头")}</h2>{focusedStream?<MediaFrame options={[]} label={lt("摄像头")}><StreamVideo stream={focusedStream} label={lt("摄像头预览")} local={focusedPeer?.id===peerRef.current}/></MediaFrame>:<p>{lt("这个摄像头已经关闭。")}</p>}</>:modal==='member'?<MemberProfile friends={friends} onConfigureFriends={configureFriends} onFriendError={notify} member={member} self={member?.user_id===user?.id} voice={member?speechVolume(member.id):1} night={nightLevel(member??undefined)!==undefined} onNight={changeNightMode} share={member?channelAudio.level('screen',member.user_id,member.identity_key):1} music={musicVolume} onMusic={value=>channelAudio.change({musicVolume:value})} onVoice={changeMemberVolume} onShare={v=>{if(member)setShareVolume(member,v)}} owner={owner} mayKick={mayKick} secure={secureControls} busy={busy} onRole={()=>run(()=>memberAction(member?.role==='admin'?'member':'admin'))} onModerate={(kind,blocked)=>run(()=>moderateMember(kind,blocked))} onKick={()=>run(()=>memberAction('kick'))} onDone={()=>setModal('')}/>:
   modal==='auth'?<><LanguageSettings onError={notify}/><span className="brand-mark modal-brand"><AudioLines size={25}/></span><div className="auth-tabs"><button className={authMode==='login'?'active':''} onClick={()=>setAuthMode('login')}>{lt("登录")}</button><button className={authMode==='register'?'active':''} onClick={()=>setAuthMode('register')}>{lt("注册")}</button></div><h2 id="modal-title">{authMode==='recover'?lt("找回你的账号。"):authMode==='login'?lt("欢迎回来。"):lt("你的声栖时刻，从这里开始。")}</h2><p>{authMode==='recover'?lt("填写注册邮箱、恢复码和新密码。"):lt("和喜欢的人，分享平凡又美好的一天。")}</p><form onSubmit={submitAuth}>{authMode==='register'&&<label>{lt("昵称")}<input required maxLength={24} autoComplete="nickname" value={name} onChange={e=>setName(e.target.value)} placeholder={lt("朋友怎么称呼你？")}/></label>}<label>{lt("邮箱")}<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>{authMode==='recover'&&<label>{lt("恢复码")}<input required autoComplete="off" value={recoveryInput} onChange={e=>setRecoveryInput(e.target.value)} placeholder={lt("注册或账号设置时保存的恢复码")}/></label>}<label>{authMode==='recover'?lt("新密码"):lt("密码")}<input type="password" required autoComplete={authMode==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder={lt("填写密码，无长度下限")}/></label>{desktop&&authMode!=='recover'&&<label className="remember-choice"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>{lt("在这台电脑记住登录（30 天）")}</label>}<button className="button full" disabled={busy}>{busy?<LoadingRing size={18}/>:<>{authMode==='recover'?lt("重置密码"):authMode==='register'?lt("创建账号"):lt("登录声栖")}<ArrowRight size={17}/></>}</button></form>{authMode==='login'&&<button className="text-button" onClick={()=>{setPassword('');setAuthMode('recover')}}>{lt("忘记密码？使用恢复码找回")}</button>}<small className="modal-hint">{lt("登录本机账号后，可用同一身份加入不同频道。请妥善保存恢复码。")}</small></>:
   modal==='manage'?<><span className="modal-symbol mint"><Settings size={25}/></span><h2 id="modal-title">{lt("管理「")}{managed?.name}」</h2><p>{lt("创建者可以停止、重新启用或删除频道。")}</p><div className={'host-status '+(managed?.status==='paused'?'paused':'')}><i/>{managed?.status==='paused'?lt("频道已停止"):lt("频道已启用")}<b>{managed?.network_mode==='p2p'?lt("P2P 自建入口"):managed?.network_mode==='lan'?lt("局域网"):lt("端口映射")}</b></div><div className="info-note">{lt("停止频道会断开成员连接，保留聊天记录和邀请码。重新启用后，成员可以重新加入。")}</div>{managed?.owner===user?.id?<>{managed?.status==='paused'?<button className="button full" disabled={busy} onClick={()=>run(()=>manageRoom('resume'))}><RotateCcw size={17}/>{lt("重新启用频道")}</button>:<button className="button full outline" disabled={busy} onClick={()=>run(()=>manageRoom('pause'))}><Pause size={17}/>{lt("停止频道")}</button>}{managed?.status!=='paused'&&<button className="text-button" onClick={()=>run(()=>enter(managed!))}>{lt("进入频道")}<ArrowRight size={15}/></button>}<button className="text-button danger" disabled={busy} onClick={()=>setModal('delete')}><Trash2 size={15}/>{lt("删除频道")}</button></>:<p>{lt("请联系创建者重新启用。")}</p>}</>:
   modal==='delete'?<><span className="modal-symbol peach"><Trash2 size={25}/></span><h2 id="modal-title">{lt("删除这个频道？")}</h2><p>「{managed?.name}{lt("」及其全部文字聊天记录会被永久删除，成员将立即断开，原邀请码也会失效。")}</p><button className="button full destructive" disabled={busy} onClick={()=>run(()=>manageRoom('delete'))}>{lt("确认删除频道与聊天记录")}</button><button className="text-button" disabled={busy} onClick={()=>setModal('manage')}>{lt("保留频道，返回")}</button></>:
   modal==='watch'?<>
    <span className="modal-symbol lavender"><Clapperboard size={25}/></span>
    <h2 id="modal-title">{lt('开启一起看')}</h2>
    <div className="watch-start-tabs" role="group" aria-label={lt('视频来源')}>
     <button type="button" aria-pressed={watchInput==='url'} className={watchInput==='url'?'active':''} disabled={!!watchPreparing} onClick={()=>{setWatchInput('url');setWatchParseError('')}}>{lt('网页或视频直链')}</button>
     <button type="button" aria-pressed={watchInput==='file'} className={watchInput==='file'?'active':''} disabled={!!watchPreparing} onClick={()=>{setWatchInput('file');setWatchParseError('')}}>{lt('本地视频')}</button>
    </div>
    <form className="watch-start-form" aria-busy={!!watchPreparing} onSubmit={e=>void saveWatch(e)}>
     <fieldset disabled={!!watchPreparing}>
      <div className="watch-start-source">
       {watchInput==='url'?<label>{lt('视频链接')}<input autoFocus inputMode="url" required placeholder="https://…" value={videoUrl} onChange={e=>{setVideoUrl(e.target.value);setWatchSources({});setWatchParseError('')}}/></label>:
        <div className="watch-local-source"><label>{lt('本地视频')}<input autoFocus required value={watchFile} onChange={e=>{setWatchFile(e.target.value);setWatchParseError('')}}/></label>
         <button type="button" className="button outline" onClick={()=>run(chooseWatchFile)}><FolderOpen size={16}/>{lt('选择文件')}</button></div>}
       <small>{lt(watchInput==='url'?'支持普通 HTTPS 网页、媒体直链和 B 站普通视频链接。':'选择有权共享的视频文件。')}</small>
      </div>
      <label>{lt('视频名称')}<input maxLength={160} value={videoTitle} onChange={e=>setVideoTitle(e.target.value)}/></label>
     </fieldset>
     {watchParseError&&<p className="watch-parse-error" role="alert">{lt(watchParseError)}</p>}
     {watchPreparing==='resolve'&&<div className="watch-parse-progress" role="status"><LoadingRing size={20}/><strong>{lt('正在解析视频…')}</strong><button type="button" onClick={cancelWatchPreparation}>{lt('取消解析')}</button></div>}
     <button className="button full" disabled={!!watchPreparing} aria-busy={!!watchPreparing}>{watchPreparing&&<LoadingRing size={17}/>} {lt('开启一起看')}</button>
    </form>
   </>:
   modal==='music'?<><span className="modal-symbol lavender"><Music2 size={25}/></span><h2 id="modal-title">{lt("把喜欢的歌，一起听。")}</h2><p>{lt("选择声音来源，只分享它的音频。麦克风、屏幕共享都可以独立开关。")}</p><div className="auth-tabs"><button className={musicKind==='app'?'active':''} onClick={()=>setMusicKind('app')}>{lt("应用音乐")}</button><button className={musicKind==='tab'?'active':''} onClick={()=>setMusicKind('tab')}>{lt("浏览器标签页")}</button></div>{musicKind==='app'?<><div className="music-source-header"><span>{lt("显示有任务栏窗口的应用；先播放声音，再点刷新")}</span><button disabled={busy} onClick={()=>run(refreshMusic)}><RotateCcw size={13}/>{lt("刷新")}</button></div>{!musicSupported?<div className="info-note">{lt("单个应用音频需要支持此接口的 Windows（推荐 Windows 11）。当前系统可改用浏览器标签页音频。")}</div>:<div className="music-sources">{musicSources.length?musicSources.map(source=><button key={source.id} disabled={busy} onClick={()=>run(()=>startMusic(source))}><ApplicationIcon source={source}/><span><strong>{source.name}</strong><small>{source.title||source.process}</small></span>{busy?<LoadingRing size={16}/>:<Play size={16}/>}</button>):<div className="info-note">{lt("还没有找到应用。请打开音乐软件，播放歌曲后点击刷新。")}</div>}</div>}<small className="modal-hint">{lt("只采集所选应用及其子进程；浏览器应用可能包含多个标签页。托盘后台应用请先打开主窗口再刷新。受保护内容可能无法采集。")}</small></>:<><div className="info-note">{lt("选择音乐网页所在的浏览器，打开采集页后选择标签页，并勾选“共享标签页音频”。保留采集页；只传声音，不传画面。")}</div><label>{lt("音乐标签页所在浏览器")}<select aria-label={lt("一起听标签页浏览器")} disabled={busy} value={musicBrowser} onChange={e=>setMusicBrowser(e.target.value)}><option value="edge">Microsoft Edge</option><option value="chrome">Google Chrome</option></select></label><button disabled={busy} className="button full" onClick={()=>run(()=>startMusic())}><Music2 size={17}/>{busy?lt("请在浏览器采集页选择标签页…"):lt("选择标签页音频")}</button>{busy&&<button className="text-button" onClick={()=>run(stopMusic)}>{lt("取消本次一起听")}</button>}<small className="modal-hint">{lt("你的本地播放会继续。停止共享后，朋友将不再收到这一路声音。")}</small></>}{music&&<button className="text-button danger" onClick={()=>run(stopMusic)}>{lt("停止当前音乐共享")}</button>}</>:
   modal==='create'?<ChannelCreateForm
    tabs={channelDialogTabs&&<ChannelDialogTabs active="create" compact disabled={busy} onChange={mode=>open(mode,true)}/>}
    roomName={roomName} topic={topic} capacity={maxMembers} onName={setRoomName} onTopic={setTopic} onCapacity={setMaxMembers}
    network={desktop&&<ChannelNetworkFields mode={networkMode} local={newTcpPort} external={newExternalPort}
     udpLocal={newUDPPort} udpExternal={newExternalUDPPort} onMode={setNetworkMode} onLocal={setNewTcpPort}
     onExternal={setNewExternalPort} onUDPLocal={setNewUDPPort} onUDPExternal={setNewExternalUDPPort}>
     {p2pPicker('create')}
     {p2pDiagnostic.check.result?.reason==='unreachable'&&<button type="button" className="button outline p2p-retry-create" disabled={busy} onClick={()=>void createRoom(undefined,true)}>{lt('仍使用此线路创建')}</button>}
    </ChannelNetworkFields>}
    files={desktop&&<ChannelFileOptions origin={newFileOrigin} directory={newUploadDirectory} archiveCode={newArchiveCode}
     quota={fileQuotaAmount} unit={fileQuotaUnit} rate={newUploadRate} onOrigin={setNewFileOrigin} onArchiveCode={setNewArchiveCode}
     onQuota={setFileQuotaAmount} onUnit={setFileQuotaUnit} onRate={setNewUploadRate} onError={notify} onChoose={async()=>{
      const value=await window.tongpin!.storageChoose();
      if(!value.canceled)setNewUploadDirectory(value.path);
     }}/>}
    busy={busy} submitting={pendingAction==='create'} blocked={desktop&&networkMode==='p2p'&&(!p2pLineId||!!p2pDiagnostic.check.pending)}
    onSubmit={createRoom} onCancel={dismissModal}/>:
   modal==='robots'?<RobotPanel key={(network?.mode||'host')+':'+(room?.id||'')+':'+voiceGroup} room={robotTargetRoom} activeGroup={activeVoice?.id||''} remote={network?.mode==='guest'} onError={notify}/>:modal==='join'?<><span className="modal-symbol lavender"><LinkIcon size={25}/></span><h2 id="modal-title">{lt("朋友的房间，在等你。")}</h2><p>{desktop?lt("粘贴 TP 开头的频道码或声栖邀请链接，即可连接频道所在的服务器或朋友电脑。"):lt("粘贴邀请链接，或者输入房间邀请码。")}</p>{desktop&&user&&<div className="friend-join-list"><h3>{lt("好友的房间")}</h3>{friends?.contacts?.filter((f:any)=>f.state==='accepted').map((friend:any)=><button className="friend-join-row" key={friend.key} disabled={!friend.online||!friend.room||busy} onClick={()=>run(()=>joinFriend(friend.key))}><strong>{friend.name}</strong><span>{friends.error?lt("联络服务不可达"):friend.online?friend.room?lt("在线 · ")+friend.room.name:lt("在线 · 暂未在房间"):lt("离线")}</span></button>)}{!friends?.contacts?.some((f:any)=>f.state==='accepted')&&<p>{lt("返回“我的客厅”，在右侧好友列表配置联络服务并添加好友。")}</p>}</div>}<form onSubmit={joinRoom}><label>{lt("邀请码 / 邀请链接")}<input autoFocus required value={code} onChange={e=>setCode(e.target.value)} placeholder={desktop?'TP1-… / TP2-… / tongpin://…':lt("输入 10 位邀请码")}/></label><button className="button full" aria-busy={pendingAction==='join'} disabled={busy}>{pendingAction==='join'?<><LoadingRing/>{lt('正在加入频道…')}</>:<>{busy?<LoadingRing size={18}/>:<>{lt("加入房间")}<ArrowRight size={17}/></>}</>}</button></form></>:
   modal==='p2p'?<P2PEntrySettings port={network?.port||3781} onDone={closeP2P}/>:
   modal==='p2p-open'&&p2pOpening?<><h2 id="modal-title">{lt('选择 P2P 线路')}</h2><p>{p2pOpening.room.name}</p>
    {p2pPicker('p2p-open')}
    <button type="button" className="button full" disabled={busy||!p2pLineId||p2pDiagnostic.check.pending} onClick={()=>void applyP2P()}>{lt(p2pOpening.enter?'检测并进入频道':'检测并启用线路')}</button>
    {p2pDiagnostic.check.result?.reason==='unreachable'&&<button type="button" className="button full outline" disabled={busy} onClick={()=>void applyP2P(true)}>{lt('仍使用此线路')}</button>}
    {p2pOpening.enter&&<button type="button" className="text-button" disabled={busy} onClick={()=>run(async()=>{await enterSidebarRoom(p2pOpening.room);setModal('')})}>{lt('直接进入频道')}</button>}
   </>:
   modal==='invite'?<InviteDialog friends={friends} onFriends={setFriends} onError={notify} key={room?.id} room={room} desktop={desktop} lanAddresses={lanAddresses} lanAddress={lanAddress} onLanAddress={setLanAddress} onCopy={copyInvite} preferredLine={room?.p2pLineId||homeRooms.find(item=>item.id===room?.id)?.p2pLineId} onConfigureP2P={desktop&&network?.mode==='host'&&room?.network_mode==='p2p'?()=>openP2P('invite'):undefined} onCreateP2P={desktop&&network?.mode==='host'&&!network?.serverHosted&&room?.owner===user?.id?()=>{setNetworkMode('p2p');setModal('create')}:undefined}/>: 
   modal==='share'?<ShareDialog blocked={blockedApps} onBlock={(source,checked)=>void changeBlockedApp(source,checked)} saving={audioSaving} preferencesAvailable={!!window.tongpin?.audioConfigure} kind={shareKind} onKind={setShareKind} sound={shareSound} onSound={setShareSound} app={shareApp} onApp={setShareApp} apps={shareApps} supported={(shareKind==='desktop'?shareCheck?.desktop:shareCheck?.application)?.available!==false} loading={shareAppsLoading} error={shareAppsError} browser={shareBrowser} onBrowser={setShareBrowser} busy={shareBusy} desktop={desktop} quality={quality} onQuality={value=>run(()=>changeQuality(value))} onRefresh={()=>void refreshShareApps()} onStart={()=>run(startShare)} onCancel={cancelShareStart} check={shareCheck} checking={shareChecking} checkError={shareCheckError} onCheck={()=>{void checkShareAudio();void refreshShareApps()}} onCopy={()=>run(copyShareCheck)}/>:
   modal==='author'?<><h2 id="modal-title">{lt("声栖作者")}</h2><AuthorInfo/></>:modal==='settings'?<><h2 id="modal-title">{lt("全局设置")}</h2><nav className="settings-tabs" aria-label={lt('设置分类')}>{[['general','常规'],['appearance','外观'],['audio','音频'],['network','连接与画质'],['storage','存储'],['security','安全'],...(chrome.available?[['companion','声栖桌宠模式'],['caption','标题栏']]:[])].map(([id,label])=><button type="button" key={id} aria-pressed={settingsTab===id} className={settingsTab===id?'active':''} onClick={()=>setSettingsTab(id)}>{lt(label)}</button>)}</nav><div className="settings-grid"><div className="settings-content">{chrome.available&&settingsTab==='caption'&&<DesktopShortcutSettings model={captionShortcuts} title={activeRoomName} skin={companionSkin.skin} onSaved={()=>notify(lt('标题栏布局已保存'))}/>}<section className="settings-section" hidden={settingsTab!=="general"}><LanguageSettings onError={notify}/>{chrome.available&&<ActivitySetting model={activity} onError={notify}/>}<button type="button" className="settings-action replay-tour" onClick={()=>{setModal('');setTourPage(currentTour)}}><span className="settings-action-icon"><Compass size={17}/></span><span>{lt('重新观看新手教程')}</span><ArrowRight size={16}/></button><UpdatePanel settings onMessage={notify}/><p>{desktop?lt("画质保存在当前浏览器；频道端口保存在本机，重启后仍然有效。"):lt("设置仅保存在当前浏览器。")}</p>{desktop&&<label>{lt("关闭窗口时")}<select aria-label={lt("关闭窗口时")} value={closeAction} onChange={e=>{const action=e.target.value;run(async()=>{await window.tongpin!.windowBehavior({action});setCloseAction(action);notify(lt("关闭选项已保存"))})}}><option value="ask">{lt("每次询问")}</option><option value="minimize">{lt("最小化到托盘，保持通话")}</option><option value="exit">{lt("退出软件并离开频道")}</option></select></label>}</section>{settingsTab==='appearance'&&<ColorThemeSettings selected={theme} onSelect={chooseTheme}/>}<section className="settings-section" hidden={settingsTab!=="audio"}><h3>{lt("音频与连接")}</h3><label className="auto-mic-setting"><span className="audio-setting-icon"><Mic size={19}/></span><span><strong>{lt('加入语音时的麦克风')}</strong><small>{lt('记住你最后一次手动开关，加入语音时恢复。')}</small></span><select aria-label={lt('加入语音时的麦克风')} value={channelAudio.settings.micMode} onChange={e=>{const mode=e.target.value;if(mode==='on'||mode==='off'||mode==='remember')channelAudio.change({micMode:mode},true)}}><option value="remember">{lt('记住上次状态')}</option><option value="on">{lt('每次开启')}</option><option value="off">{lt('每次关闭')}</option></select></label><div className="self-audio-settings"><label className="self-volume-control">{lt("我的麦克风音量 · ")}{Math.round(micVolume*100)}%<input aria-label={lt("我的麦克风音量")} type="range" min="0" max="200" value={Math.round(micVolume*100)} onChange={e=>changeMicVolume(Number(e.target.value)/100)}/></label><label className="self-volume-control">{lt("接收总音量 · ")}{Math.round(receiveVolume*100)}%<input aria-label={lt("接收总音量")} type="range" min="0" max="100" value={Math.round(receiveVolume*100)} onChange={e=>changeReceiveVolume(Number(e.target.value)/100)}/></label></div><label className="noise-selector">{lt("降噪强度")}<select aria-label={lt("麦克风降噪强度")} value={noiseLevel} onChange={e=>run(()=>changeNoise(e.target.value))}><option value="off">{lt("关闭降噪")}</option><option value="low">{lt("轻度")}</option><option value="medium">{lt("标准")}</option><option value="high">{lt("强力")}</option></select><small>{lt("标准档会在本机压低背景噪声和鼠标声。轻声较多时可选轻度。")}</small></label></section><section className="settings-section" hidden={settingsTab!=="network"}>{desktop&&<MainConnectionSettings onMessage={notify}/>}{desktop&&!network?.serverHosted&&<button type="button" className="button outline" onClick={()=>openP2P('network')}>{lt('配置 P2P 线路')}</button>}{desktop&&<button className="port-settings-card" onClick={()=>run(showPorts)}><Settings size={20}/><span><strong>{lt("频道端口设置")}</strong><small>{network?.mode==='guest'?lt("当前连接朋友的频道 · 本机端口由自己设置"):lt("软件端口 ")+(network?.port||3781)+lt(" · 外部端口 ")+(network?.externalPort||3781)}</small></span><ArrowRight size={17}/></button>}{desktop&&<label>{lt("媒体连接方式")}<select value={connectMode} onChange={e=>setConnectMode(e.target.value)}><option value="auto">{lt('自动 · 按频道选择')}</option><option value="direct">{lt('优先 P2P 直连，失败自动中转')}</option><option value="relay">{lt('始终使用服务器中转')}</option></select></label>}<label>{lt("默认共享画质")}<select value={quality} onChange={e=>run(()=>changeQuality(e.target.value))}><option value="720">720p / 30fps</option><option value="1080">1080p / 30fps</option><option value="1440">1440p / 30fps</option><option value="2160">2160p / 30fps</option></select></label>{<details><summary>{lt("高级连接设置 · TURN 中转")}</summary><p>{lt("不同网络无法直连时，可填写你自己的中转服务配置。请勿填入长期管理员密钥。")}</p><textarea aria-label={lt("TURN 中转配置")} value={turn} onChange={e=>setTurn(e.target.value)} placeholder={'[{"urls":"turn:your-server:3478","username":"user","credential":"temporary-password"}]'}/></details>}<div className="info-note">{desktop?lt("自动模式下，支持 UDP 的独立服务器优先使用 UDP 通话。局域网和 P2P 优先尝试直连。"):hasTurn?lt("已启用中转配置"):lt("当前默认使用 STUN 协助直连，复杂网络需配置 TURN。")}{lt("设置在下次进入房间时生效。")}</div></section><section className="settings-section" hidden={settingsTab!=="storage"}>{desktop&&<StorageSettings onMessage={notify}/>}</section><section className="settings-section" hidden={settingsTab!=="security"}>{desktop&&<SecurityPanel onMessage={notify}/>}</section>{chrome.available&&settingsTab==="companion"&&<section className="settings-section"><CompanionSkinSetting library={companionSkin} preferences={chrome.companionPreferences} onError={notify}/></section>}</div><aside className="settings-author"><div className="settings-app-brand"><button type="button" className="settings-echo-logo" aria-label={lt("声栖图标")} onClick={logoClick}><img src="/favicon.svg" alt="" width="42" height="42"/></button><strong>声栖</strong><small className="settings-app-version">v{network?.version||'1.0.0'}{desktop&&<span className="settings-build-tag">{lt('GitHub 版')}</span>}</small></div><AuthorInfo/></aside></div>{!editingCaption&&<footer className="settings-save"><button className="button full" onClick={saveSettings}><Check size={17}/>{lt("保存设置")}</button></footer>}</>:
   modal==='ports'?<><span className="modal-symbol mint"><Settings size={25}/></span><h2 id="modal-title">{lt("端口，按你的习惯来。")}</h2><p>{lt("设置这台电脑开频道时使用的端口，保存后立即生效，重启软件也会保留。")}</p>{network?.mode==='guest'?<><div className="info-note">{lt("你正在连接朋友的频道，房主端口由朋友设置。请先回到“我的电脑开房”，再修改本机端口。")}</div><button className="button full" onClick={()=>run(showNetwork)}>{lt("查看连接与开房设置")}<ArrowRight size={17}/></button></>:<><div className={'host-status '+(!network?.running?'paused':'')}><i/>{network?.running?lt("房主服务运行中"):lt("房主服务未运行")}<b>{lt("当前 TCP ")}{network?.port}</b></div><form onSubmit={savePorts}><label>{lt("软件监听端口 ")}<small>{lt("路由器的内部端口")}</small><input required type="number" min="1" max="65535" step="1" value={hostPort} disabled={busy} onChange={e=>{setHostPort(e.target.value);if(samePort)setMappedPort(e.target.value);setPortError('');setPortStatus('')}}/></label><label className="audio-choice"><input type="checkbox" checked={samePort} disabled={busy} onChange={e=>{setSamePort(e.target.checked);if(e.target.checked)setMappedPort(hostPort);setPortError('');setPortStatus('')}}/><span>{lt("外部端口与软件端口相同")}<small>{lt("通常保持相同即可；也可以取消勾选，分别填写")}</small></span></label><label>{lt("路由器外部端口 ")}<small>{lt("朋友连接时使用")}</small><input required type="number" min="1" max="65535" step="1" value={mappedPort} disabled={busy||samePort} onChange={e=>{setMappedPort(e.target.value);setPortError('');setPortStatus('')}}/></label><div className="mapping-box port-preview"><strong>{lt("保存后，路由器端口映射这样填")}</strong><p>{lt("协议：")}<b>TCP</b><br/>{lt("外部端口：")}<b>{mappedPort||'—'}</b><br/>{lt("内部端口：")}<b>{hostPort||'—'}</b><br/>{lt("内部 IP：")}<b>{network?.primaryLAN||network?.lan?.[0]||lt("房主的局域网 IP")}</b></p></div><div className="info-note">{lt("更改软件监听端口会断开朋友的连接。保存后请更新路由器映射，并发送新的邀请地址。局域网不需要路由器映射，但也要使用新邀请。若端口被占用，原有服务继续运行。")}</div>{portError&&<div className="port-feedback error" role="alert">{lt(portError)}</div>}{portStatus&&<div className="port-feedback success" role="status">{lt(portStatus)}</div>}<button className="button full" disabled={busy}>{busy?<><LoadingRing size={17}/>{lt("正在检查并应用…")}</>:<><Check size={17}/>{lt("保存并应用端口")}</>}</button></form>{room&&<button className="button full outline" disabled={busy} onClick={()=>setModal('invite')}><Copy size={17}/>{lt("复制新邀请")}</button>}<button className="text-button" disabled={busy} onClick={()=>setModal('settings')}>{lt("返回设置")}</button></>}</>:
   modal==='network'?<><span className="modal-symbol mint"><Monitor size={25}/></span><button className="button full outline" disabled={diagnosing} onClick={()=>run(diagnoseConnection)}>{diagnosing?lt("正在检查连接…"):lt("检测当前连接 / 本机端口")}</button>{diagnostic&&<div className="diagnostic-result">{diagnostic.checks?.map((check:any)=><div key={lt(check.name)}><strong>{lt(check.name)} · {check.endpoint}</strong>{check.stages.map((stage:any)=><p key={lt(stage.name)}>{stage.ok?'✓':'×'} {lt(stage.name)}：{lt(stage.message)}（{stage.ms} ms）</p>)}</div>)}<small>{lt(diagnostic.message)}</small></div>}<h2 id="modal-title">{network?.serverHosted?lt("已连接独立服务器。"):network?.mode==='guest'?lt("连接朋友的电脑。"):lt("创建频道，你就是房主。")}</h2>{desktop&&<button type="button" className="button outline" onClick={()=>openP2P('network')}>{lt('配置 P2P 线路')}</button>}<p>{network?.mode==='guest'?lt("当前服务地址：")+network.remoteAddress:lt("创建频道后自动启动服务；你的电脑需要保持开机，软件需要保持运行。")}</p>{network?.mode==='host'?<><div className="host-status"><i/>{network.running?lt("房主服务运行中"):lt("房主服务已停止")}<b>TCP {networkRoomMapping?.port??network.port}</b></div><div className="mapping-box"><div className="mapping-heading"><strong>{lt("路由器端口映射这样填")}</strong>{!networkRoomMapping&&<button onClick={()=>run(showPorts)}>{lt("更改端口")}<ArrowRight size={13}/></button>}</div><p>{lt("协议：")}<b>TCP</b><br/>{lt("外部端口：")}<b>{externalPort||3781}</b><br/>{lt("内部端口：")}<b>{networkRoomMapping?.port??network.port}</b><br/>{lt("内部 IP：")}<b>{network.primaryLAN||network.lan?.[0]||lt("未检测到局域网 IPv4")}</b></p>{networkRoomMapping&&<div className="channel-port-rule"><span>{lt('UDP 语音和机器人音乐')} · {lt('选填')}</span><strong>UDP {networkRoomMapping.externalUDPPort??networkRoomMapping.externalPort} → {networkRoomMapping.udpPort??networkRoomMapping.port}</strong></div>}<small>{networkRoomMapping?lt("需要 UDP 时，请另建一条 UDP 映射，并放行对应的 UDP 入站端口。"):lt("同一局域网无需路由器映射。Windows 防火墙请放行内置 Node.js 运行环境的 TCP 入站连接；软件不会自动修改防火墙或路由器。")}</small></div><label>{lt("公网 IP 或域名")}<div className="address-input"><input value={publicAddress} onChange={e=>setPublicAddress(e.target.value)} placeholder={lt("例如：你的公网 IPv4")}/><button type="button" onClick={()=>run(async()=>{const result=await window.tongpin!.detectIP();setPublicAddress(result.address);notify(lt("已获取出口 IPv4，但这不代表路由器已映射或外网可达"))})}>{lt("获取公网 IP")}</button></div></label>{!networkRoomMapping&&<label>{lt("外部端口")}<input type="number" min="1" max="65535" value={externalPort} onChange={e=>setExternalPort(e.target.value)}/></label>}<div className="info-note">{lt("外网连通尚未验证。如果路由器 WAN 地址是 10.x、172.16–31.x、192.168.x 或 100.64–127.x，可能还有上级路由或运营商内网，单层映射未必能用。可申请公网 IP 或使用组网工具。")}</div><button className="button full" onClick={()=>run(saveNetwork)}><Check size={17}/>{lt("保存邀请地址设置")}</button>{room&&<button className="button full outline" onClick={()=>setModal('invite')}><Users size={17}/>{lt("去邀请朋友")}</button>}{!network.running&&<button className="button full outline" onClick={()=>run(async()=>{setNetwork(await window.tongpin!.start());notify(lt("房主服务已重新启动，已启用的频道恢复开放"))})}><RotateCcw size={17}/>{lt("重新启动房主服务")}</button>}{network.running&&<button className="text-button danger" onClick={()=>run(async()=>{if(roomRef.current)await leave();setNetwork(await window.tongpin!.stop());notify(lt("房主服务已停止，可在此重新启动"))})}>{lt("停止房主服务")}</button>}</>:<><div className="info-note">{lt("加入者无需映射端口。媒体优先尝试 P2P 直连；不通时由房主中转。新版房主支持音频与视频分路。直链视频由每位观众分别加载。")}</div><button className="button full" onClick={()=>run(openLocal)}>{lt("回到我的电脑开房")}<ArrowRight size={17}/></button></>}</>:
   modal==='username'?<><h2 id="modal-title">{lt("更改用户名")}</h2><p>{lt("只更改显示名称，账号身份、房间权限和密码保持不变。")}</p><form onSubmit={e=>run(()=>saveUsername(e))}><label>{lt("新用户名")}<input aria-label={lt("新用户名")} autoFocus required maxLength={24} value={profileName} onChange={e=>setProfileName(e.target.value)}/></label><button className="button full" disabled={busy}>{lt("保存用户名")}</button></form><button className="text-button" onClick={()=>setModal('account')}>{lt("返回账号设置")}</button></>:modal==='password'?<><h2 id="modal-title">{lt("更改密码")}</h2><p>{lt("已登录即可更改，无需旧密码或验证码。")}</p><form onSubmit={e=>run(()=>changePassword(e))}><label>{lt("新密码")}<input aria-label={lt("新密码")} type="password" autoComplete="new-password" required value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><label>{lt("确认新密码")}<input aria-label={lt("确认新密码")} type="password" autoComplete="new-password" required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label><button className="button full" disabled={busy}>{lt("保存新密码")}</button></form><button className="text-button" onClick={()=>setModal('account')}>{lt("返回账号设置")}</button></>:modal==='account'?<AccountProfile friends={friends} onConfigureFriends={configureFriends} user={user} desktop={desktop} remembered={!!network?.remember} busy={busy} onSaved={value=>{setUser(current=>current?.id===value.id?{...current,avatar:value.avatar}:current);notify(lt('头像已更新'))}} onError={notify} onName={()=>{setProfileName(user?.name||'');setModal('username')}} onPassword={()=>{setNewPassword('');setConfirmPassword('');setModal('password')}} onRecovery={()=>{setPassword('');setModal('generateRecovery')}} onForget={()=>run(async()=>{setNetwork(await window.tongpin!.rememberLogin({enabled:false}));setRemember(false);notify(lt('已取消记住登录，当前登录仍可继续使用'))})} onSettings={()=>setModal('settings')} onLogout={()=>run(async()=>{await leave().catch(()=>{});await channelAudio.flush();await api('auth/logout',{});setUser(null);setRooms([]);setHomeRooms([]);setHomeUser('');setModal('');window.dispatchEvent(new Event('tongpin-main-changed'));notify(lt('已退出登录'))})}/>:
   <><span className="modal-symbol mint"><Headphones size={25}/></span><h2 id="modal-title">{lt("简单几步，就能声栖。")}</h2><AuthorInfo/><div className="guide"><p><b>01</b><span><strong>{lt("创建或加入房间")}</strong>{lt("注册账号，创建房间，再把邀请链接发给朋友。")}</span></p><p><b>02</b><span><strong>{lt("想聊就聊，想分享就分享")}</strong>{lt("开启麦克风，或选择一个窗口、标签页、整个桌面共享。")}</span></p><p><b>03</b><span><strong>{lt("把好看的，留给一起看")}</strong>{lt("每位成员都能添加视频直链同步播放；也能共享平台画面，或开启一起听。")}</span></p></div><div className="info-note">{lt("人数可在创建频道时自定义，0 表示不限人数。频道旁的“···”可停止、恢复和删除；“一起听”可以选择应用或浏览器标签页的声音。")}</div><button className="button full" onClick={()=>setModal('')}>{lt("知道啦")}<Check size={17}/></button></>}
  </section></div>}
  {toast&&<div className="toast" role="status"><span className="toast-dot"/>{lt(toast)}<button aria-label={lt("关闭提示")} onClick={()=>setToast('')}><X size={15}/></button></div>}
 </div></VoiceActivity>
}





