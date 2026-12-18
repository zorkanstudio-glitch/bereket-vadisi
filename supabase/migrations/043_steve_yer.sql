-- 043: Steve'de taş fırın ve köpek kulübesi görünür yerlere taşındı
update public.farms set snap = jsonb_set(jsonb_set(snap,'{objs,232}','{"id":233,"t":"tas_firin","x":22,"y":19}'),'{objs,352}','{"id":353,"t":"kopek_kulubesi","x":14,"y":24}'), t=now() where id='8f5f1c31-7939-428e-966e-7a3e92572594';
