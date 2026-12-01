export type User = {
  id: string;
  email: string;
  is_demo: boolean;
  time_zone: string | null;
};

export type MeUpdate = Pick<User, "time_zone">;
