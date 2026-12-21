export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class World{
 constructor(model){this.w=model.width;this.h=model.height}
 inside(x,y){return x>=0&&y>=0&&x<=this.w&&y<=this.h}
}
export function lengthOf(points){return points.reduce((d,p,i)=>d+(i?Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0),0)}
export function hours(n){const m=Math.round(n*60);return m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'')}
