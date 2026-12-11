import type { Metadata } from 'next';
import './globals.css';
import './v120.css';
import './loading-ring.css';
import './voice-layout.css';
import './ui-motion.css';
import './color-theme.css';
export const metadata:Metadata={title:'声栖 · GitHub 版',description:'简单一点，靠近一点。语音聊天、屏幕共享，和朋友同步看喜欢的视频。',icons:{icon:'/favicon.svg'}};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="zh-CN"><body>{children}</body></html>}
