export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          currency: string
          default_command_cooldown_seconds: number
          default_hit_sound: string
          default_spam_duplicate_window_seconds: number
          default_spam_filter_enabled: boolean
          default_spam_min_message_interval_seconds: number
          default_win_sound: string
          google_oauth_enabled: boolean
          hero_copy: string
          id: number
          installed_at: string | null
          paypal_client_id: string | null
          paypal_client_secret: string | null
          paypal_enabled: boolean
          paypal_mode: string
          paypal_plan_id: string | null
          price_cents: number
          razorpay_enabled: boolean
          razorpay_key_id: string | null
          razorpay_key_secret: string | null
          razorpay_plan_id: string | null
          site_name: string
          stripe_enabled: boolean
          stripe_price_id: string | null
          stripe_secret_key: string | null
          trial_days: number
          trial_minutes: number
          updated_at: string
        }
        Insert: {
          currency?: string
          default_command_cooldown_seconds?: number
          default_hit_sound?: string
          default_spam_duplicate_window_seconds?: number
          default_spam_filter_enabled?: boolean
          default_spam_min_message_interval_seconds?: number
          default_win_sound?: string
          google_oauth_enabled?: boolean
          hero_copy?: string
          id?: number
          installed_at?: string | null
          paypal_client_id?: string | null
          paypal_client_secret?: string | null
          paypal_enabled?: boolean
          paypal_mode?: string
          paypal_plan_id?: string | null
          price_cents?: number
          razorpay_enabled?: boolean
          razorpay_key_id?: string | null
          razorpay_key_secret?: string | null
          razorpay_plan_id?: string | null
          site_name?: string
          stripe_enabled?: boolean
          stripe_price_id?: string | null
          stripe_secret_key?: string | null
          trial_days?: number
          trial_minutes?: number
          updated_at?: string
        }
        Update: {
          currency?: string
          default_command_cooldown_seconds?: number
          default_hit_sound?: string
          default_spam_duplicate_window_seconds?: number
          default_spam_filter_enabled?: boolean
          default_spam_min_message_interval_seconds?: number
          default_win_sound?: string
          google_oauth_enabled?: boolean
          hero_copy?: string
          id?: number
          installed_at?: string | null
          paypal_client_id?: string | null
          paypal_client_secret?: string | null
          paypal_enabled?: boolean
          paypal_mode?: string
          paypal_plan_id?: string | null
          price_cents?: number
          razorpay_enabled?: boolean
          razorpay_key_id?: string | null
          razorpay_key_secret?: string | null
          razorpay_plan_id?: string | null
          site_name?: string
          stripe_enabled?: boolean
          stripe_price_id?: string | null
          stripe_secret_key?: string | null
          trial_days?: number
          trial_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          meta: Json | null
          target: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          meta?: Json | null
          target?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          meta?: Json | null
          target?: string | null
        }
        Relationships: []
      }
      key_batches: {
        Row: {
          created_at: string
          currency: string
          duration_days: number
          id: string
          note: string | null
          pricing_id: string | null
          provider: string | null
          provider_ref: string | null
          quantity: number
          reseller_id: string | null
          status: Database["public"]["Enums"]["batch_status"]
          total_cents: number
          unit_price_cents: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string
          duration_days: number
          id?: string
          note?: string | null
          pricing_id?: string | null
          provider?: string | null
          provider_ref?: string | null
          quantity: number
          reseller_id?: string | null
          status?: Database["public"]["Enums"]["batch_status"]
          total_cents?: number
          unit_price_cents?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          duration_days?: number
          id?: string
          note?: string | null
          pricing_id?: string | null
          provider?: string | null
          provider_ref?: string | null
          quantity?: number
          reseller_id?: string | null
          status?: Database["public"]["Enums"]["batch_status"]
          total_cents?: number
          unit_price_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "key_batches_pricing_id_fkey"
            columns: ["pricing_id"]
            isOneToOne: false
            referencedRelation: "key_pricing"
            referencedColumns: ["id"]
          },
        ]
      }
      key_pricing: {
        Row: {
          active: boolean
          created_at: string
          currency: string
          duration_days: number
          id: string
          label: string
          price_cents: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          currency?: string
          duration_days: number
          id?: string
          label: string
          price_cents: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          currency?: string
          duration_days?: number
          id?: string
          label?: string
          price_cents?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      license_keys: {
        Row: {
          batch_id: string | null
          code: string
          created_at: string
          duration_days: number
          expires_at: string | null
          id: string
          redeemed_at: string | null
          redeemed_by: string | null
          reseller_id: string | null
          status: Database["public"]["Enums"]["key_status"]
        }
        Insert: {
          batch_id?: string | null
          code: string
          created_at?: string
          duration_days: number
          expires_at?: string | null
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reseller_id?: string | null
          status?: Database["public"]["Enums"]["key_status"]
        }
        Update: {
          batch_id?: string | null
          code?: string
          created_at?: string
          duration_days?: number
          expires_at?: string | null
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          reseller_id?: string | null
          status?: Database["public"]["Enums"]["key_status"]
        }
        Relationships: [
          {
            foreignKeyName: "license_keys_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "key_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          overlay_token: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          overlay_token?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          overlay_token?: string
        }
        Relationships: []
      }
      reseller_transactions: {
        Row: {
          amount_cents: number
          batch_id: string | null
          created_at: string
          currency: string
          id: string
          kind: string
          meta: Json | null
          reseller_id: string
        }
        Insert: {
          amount_cents?: number
          batch_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          kind: string
          meta?: Json | null
          reseller_id: string
        }
        Update: {
          amount_cents?: number
          batch_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          kind?: string
          meta?: Json | null
          reseller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reseller_transactions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "key_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          current_period_end: string | null
          paypal_sub_id: string | null
          plan: string | null
          provider: string | null
          status: Database["public"]["Enums"]["sub_status"]
          stripe_customer_id: string | null
          stripe_sub_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          current_period_end?: string | null
          paypal_sub_id?: string | null
          plan?: string | null
          provider?: string | null
          status?: Database["public"]["Enums"]["sub_status"]
          stripe_customer_id?: string | null
          stripe_sub_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          current_period_end?: string | null
          paypal_sub_id?: string | null
          plan?: string | null
          provider?: string | null
          status?: Database["public"]["Enums"]["sub_status"]
          stripe_customer_id?: string | null
          stripe_sub_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      trials: {
        Row: {
          ends_at: string
          started_at: string
          user_id: string
        }
        Insert: {
          ends_at: string
          started_at?: string
          user_id: string
        }
        Update: {
          ends_at?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_chat_connections: {
        Row: {
          chat_fallback: boolean
          created_at: string
          se_channel_id: string
          se_token: string
          streamelements_active: boolean
          twitch_active: boolean
          twitch_channel: string
          updated_at: string
          user_id: string
          youtube_active: boolean
          yt_api_key: string
          yt_video_id: string
        }
        Insert: {
          chat_fallback?: boolean
          created_at?: string
          se_channel_id?: string
          se_token?: string
          streamelements_active?: boolean
          twitch_active?: boolean
          twitch_channel?: string
          updated_at?: string
          user_id: string
          youtube_active?: boolean
          yt_api_key?: string
          yt_video_id?: string
        }
        Update: {
          chat_fallback?: boolean
          created_at?: string
          se_channel_id?: string
          se_token?: string
          streamelements_active?: boolean
          twitch_active?: boolean
          twitch_channel?: string
          updated_at?: string
          user_id?: string
          youtube_active?: boolean
          yt_api_key?: string
          yt_video_id?: string
        }
        Relationships: []
      }
      user_game_settings: {
        Row: {
          blocked_commands: string[]
          blocked_words: string[]
          command_cooldown_seconds: number
          created_at: string
          forced_mode: string
          hit_sound: string
          hit_sound_url: string | null
          layout: Json
          ring_bounce_sound_url: string | null
          spam_duplicate_window_seconds: number
          spam_filter_enabled: boolean
          spam_min_message_interval_seconds: number
          theme: string
          updated_at: string
          user_id: string
          win_sound: string
          win_sound_url: string | null
        }
        Insert: {
          blocked_commands?: string[]
          blocked_words?: string[]
          command_cooldown_seconds?: number
          created_at?: string
          forced_mode?: string
          hit_sound?: string
          hit_sound_url?: string | null
          layout?: Json
          ring_bounce_sound_url?: string | null
          spam_duplicate_window_seconds?: number
          spam_filter_enabled?: boolean
          spam_min_message_interval_seconds?: number
          theme?: string
          updated_at?: string
          user_id: string
          win_sound?: string
          win_sound_url?: string | null
        }
        Update: {
          blocked_commands?: string[]
          blocked_words?: string[]
          command_cooldown_seconds?: number
          created_at?: string
          forced_mode?: string
          hit_sound?: string
          hit_sound_url?: string | null
          layout?: Json
          ring_bounce_sound_url?: string | null
          spam_duplicate_window_seconds?: number
          spam_filter_enabled?: boolean
          spam_min_message_interval_seconds?: number
          theme?: string
          updated_at?: string
          user_id?: string
          win_sound?: string
          win_sound_url?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_active_key_pricing: {
        Args: never
        Returns: {
          active: boolean
          created_at: string
          currency: string
          duration_days: number
          id: string
          label: string
          price_cents: number
          sort_order: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "key_pricing"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_admin_user_list: {
        Args: never
        Returns: {
          display_name: string
          email: string
          id: string
          is_admin: boolean
          status: Database["public"]["Enums"]["sub_status"]
          trial_ends_at: string
        }[]
      }
      get_public_app_settings: {
        Args: never
        Returns: {
          currency: string
          default_command_cooldown_seconds: number
          default_hit_sound: string
          default_spam_duplicate_window_seconds: number
          default_spam_filter_enabled: boolean
          default_spam_min_message_interval_seconds: number
          default_win_sound: string
          google_oauth_enabled: boolean
          hero_copy: string
          id: number
          installed_at: string
          paypal_enabled: boolean
          paypal_mode: string
          price_cents: number
          razorpay_enabled: boolean
          razorpay_key_id: string
          site_name: string
          stripe_enabled: boolean
          trial_days: number
          trial_minutes: number
        }[]
      }
      get_reseller_summary: { Args: { _reseller?: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_installed: { Args: never; Returns: boolean }
      redeem_license_key: { Args: { _code: string }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "user" | "reseller"
      batch_status: "pending" | "paid" | "failed" | "gifted" | "cancelled"
      key_status: "unused" | "active" | "redeemed" | "revoked" | "expired"
      sub_status: "inactive" | "trialing" | "active" | "past_due" | "canceled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user", "reseller"],
      batch_status: ["pending", "paid", "failed", "gifted", "cancelled"],
      key_status: ["unused", "active", "redeemed", "revoked", "expired"],
      sub_status: ["inactive", "trialing", "active", "past_due", "canceled"],
    },
  },
} as const
