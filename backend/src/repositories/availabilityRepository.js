'use strict';
function availabilityRepository(db) {
  return {
    async list(student) {
      return (await db.query(`SELECT availability_slot_id::text,day_of_week,to_char(start_time,'HH24:MI') AS start_time,
        to_char(end_time,'HH24:MI') AS end_time FROM student_availability_slots WHERE student_id=$1
        ORDER BY day_of_week,start_time,end_time,availability_slot_id`,[student])).rows;
    },
    async lockProfile(student) {return (await db.query('SELECT user_id FROM student_profiles WHERE user_id=$1 FOR UPDATE',[student])).rows[0];},
    async replace(student,slots) {
      await db.query('DELETE FROM student_availability_slots WHERE student_id=$1',[student]);
      for(const s of slots)await db.query('INSERT INTO student_availability_slots(student_id,day_of_week,start_time,end_time) VALUES($1,$2,$3,$4)',[student,s.day_of_week,s.start_time,s.end_time]);
    },
  };
}
module.exports={availabilityRepository};
