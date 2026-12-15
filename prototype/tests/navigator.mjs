// Restore the initial open state so the map never intercepts the next gesture.
export async function useNavigator(page,action){
  const button=page.getByRole('button',{name:'画布导航器',exact:true});
  const closed=await button.getAttribute('aria-expanded')==='false';
  if(closed)await button.click();
  await page.getByRole('button',{name:action,exact:true}).click();
  if(closed)await button.click();
}
export const fitCanvas=page=>useNavigator(page,'适应全部');
