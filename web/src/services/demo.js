export function read(key){
 try {const a=JSON.parse(localStorage.getItem('talus:'+key));return Array.isArray(a)?a:[]} catch{return []}
}
export function remember(key,item){
 const list=[{...item,time:new Date().toISOString()},...read(key)].slice(0,40)
 try{localStorage.setItem('talus:'+key,JSON.stringify(list))}
 catch{throw Error('Browser storage unavailable. Nothing was saved.')}
 window.dispatchEvent(new Event('talus:'+key))
 return list
}
