import {parse} from 'acorn';

function stringValue(node){
 if(node?.type==='Literal'&&typeof node.value==='string')return node.value;
 if(node?.type==='TemplateLiteral'&&!node.expressions.length)return node.quasis[0].value.cooked;
 return null;
}

function memberName(node){
 if(node?.type!=='MemberExpression')return null;
 return node.computed?stringValue(node.property):node.property.name;
}

function binding(node,scope,videoIds){
 if(node?.type==='Identifier')return scope.get(node.name);
 if(node?.type==='NewExpression'&&node.callee.type==='Identifier'&&node.callee.name==='Hls')return {hls:true,attached:false,sources:new Set()};
 if(node?.type!=='CallExpression'||node.callee.object?.type!=='Identifier'||node.callee.object.name!=='document')return null;
 const selector=stringValue(node.arguments[0]),method=memberName(node.callee);
 if(!selector)return null;
 if(method==='createElement')return selector.toLowerCase()==='video'?'video':null;
 if(method==='getElementById')return videoIds.has(selector)?'video':null;
 if(method==='querySelector'&&(selector==='video'||selector.startsWith('video#')&&videoIds.has(selector.slice(6))||selector.startsWith('#')&&videoIds.has(selector.slice(1))))return 'video';
 return null;
}

// Recognize declarations used by HTMLMediaElement and HLS.js without executing page scripts.
export function scriptVideoReferences(script,videoIds,sourceType){
 let tree;
 try{tree=parse(script,{ecmaVersion:'latest',sourceType})}catch{return []}
 const sources=new Set(),hlsPlayers=new Set();
 const add=(target,value)=>{if(value&&target.size<12)target.add(value)};

 function visit(node,scope){
  if(!node?.type||sources.size>=12)return;
  if(node.type==='BlockStatement'||node.type.includes('Function')){
   scope=new Map(scope);
   for(const parameter of node.params??[])if(parameter.type==='Identifier')scope.delete(parameter.name);
  }
  if(node.type==='VariableDeclarator'&&node.id.type==='Identifier')scope.set(node.id.name,binding(node.init,scope,videoIds));
  if(node.type==='AssignmentExpression'&&node.operator==='='){
   if(node.left.type==='Identifier')scope.set(node.left.name,binding(node.right,scope,videoIds));
   if(memberName(node.left)==='src'&&binding(node.left.object,scope,videoIds)==='video')add(sources,stringValue(node.right));
  }
  if(node.type==='CallExpression'&&node.callee.type==='MemberExpression'){
   const receiver=binding(node.callee.object,scope,videoIds),method=memberName(node.callee);
   if(receiver==='video'&&method==='setAttribute'&&stringValue(node.arguments[0])==='src')add(sources,stringValue(node.arguments[1]));
   if(receiver?.hls){
    if(method==='loadSource')add(receiver.sources,stringValue(node.arguments[0]));
    if(method==='attachMedia'&&binding(node.arguments[0],scope,videoIds)==='video'){receiver.attached=true;hlsPlayers.add(receiver)}
   }
  }
  for(const child of Object.values(node)){
   if(Array.isArray(child)){for(const item of child)visit(item,scope)}
   else if(child?.type)visit(child,scope);
  }
 }
 try{visit(tree,new Map())}catch{return []}
 for(const player of hlsPlayers)for(const url of player.sources)add(sources,url);
 return [...sources];
}

export function videoObjectLinks(text){
 let json;
 try{json=JSON.parse(text)}catch{return []}
 const queue=[json],links=[];
 for(let i=0;i<queue.length&&i<128&&links.length<12;i++){
  const node=queue[i];
  if(Array.isArray(node)){queue.push(...node.slice(0,128));continue}
  if(!node||typeof node!=='object')continue;
  if(node['@graph'])queue.push(node['@graph']);
  const types=Array.isArray(node['@type'])?node['@type']:[node['@type']];
  if(types.some(type=>type==='VideoObject'||type==='https://schema.org/VideoObject')&&typeof node.contentUrl==='string')links.push(node.contentUrl);
 }
 return links;
}
