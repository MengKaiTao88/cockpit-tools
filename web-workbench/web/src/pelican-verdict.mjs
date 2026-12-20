// Shared by the monitor and the workbench. Keep the original judge score
// intact. A score cannot compensate for a broken frame or impossible pose.
export const criteria=[
  ['subject_clear','subject_unclear','主体不清晰','A recognizable pelican with a head, bill, neck and body joined plausibly.'],
  ['wheels_correct','wheel_missing','车轮缺失或错位','Two distinct wheels with hubs at plausible positions.'],
  ['frame_connected','frame_wrong','车架连接异常','Trace the fork and rear frame to BOTH wheel hubs. Floating, detached or misjoined tubes fail even with two perfect circles.'],
  ['posture_natural','posture_wrong','骑行姿势异常','The rider is supported above the saddle or crank and faces the steering end, not standing inside the frame or hovering beside it.'],
  ['pedals_contact','pedals_wrong','脚与踏板位置异常','Feet meet identifiable pedals around the crank, not the wheels, frame tubes or empty space.'],
  ['steering_contact','steering_wrong','车把与骑手位置异常','Handlebars connect to the fork and are within plausible reach of the wings.'],
  ['anatomy_correct','anatomy_wrong','肢体结构异常','Trace the visible limbs back to the bird. Extra legs or feet, detached or twisted parts fail.'],
  ['complete','cropped','构图有裁切','The bird and bicycle are visible without accidental clipping.'],
  ['motion_consistent','motion_wrong','骑行动作异常','Across frames, look for coordinated cycling motion. Background changes alone, drifting disconnected wheels or a rigid sliding picture fail.']
];
export const acceptedFindings=new Set(['uncertain',...criteria.flatMap(c=>c.slice(0,2))]);
export function visualCheck(item){
  const v=item?.visual;
  if(!Number.isInteger(v?.score))return null;
  const codes=new Set(v.findings||[]);
  const checks=item.animation?criteria:criteria.slice(0,-1);
  const problems=checks.filter(([,bad])=>codes.has(bad)).map(c=>c[2]);
  if(item.animation&&v.animated===false&&v.samples===3)problems.push('预览中未观察到动画');
  if(problems.length)return {state:'异常',text:problems.join('，')};
  if(codes.has('uncertain'))return {state:'待复核',text:'裁判无法确认关键结构'};
  if(!v.protocol)return {state:'待复核',text:'旧评分未核验车架、踏板和骑行关系'};
  if(checks.some(([good])=>!codes.has(good)))return {state:'待复核',text:'裁判未逐项确认骑行结构'};
  if(item.animation&&(!v.animated||v.samples!==3))return {state:'待复核',text:'动画帧不足，无法确认骑行动作'};
  const p=v.parts;
  if(!Array.isArray(p)||p.length!==4||p[0]<2||p[1]<3||p[2]<2||p[3]<1||p.reduce((a,b)=>a+b,0)!==v.score)
    return {state:'待复核',text:'分项评分与完整骑行结论不符'};
  return {state:'正常',text:item.animation?'骑行结构完整，动作连贯':'骑行结构完整，姿势自然'};
}
