-- Missed chores: an unfinished occurrence expires when the chore's next one comes due.
ALTER TYPE "ChoreStatus" ADD VALUE 'EXPIRED';
