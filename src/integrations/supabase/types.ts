export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      about_sections: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          display_order: number;
          id: string;
          image_url: string | null;
          is_active: boolean;
          title: string;
          updated_at: string;
        };
        Insert: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          title: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          display_order?: number;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      announcement_reads: {
        Row: {
          announcement_id: string;
          read_at: string;
          user_id: string;
        };
        Insert: {
          announcement_id: string;
          read_at?: string;
          user_id: string;
        };
        Update: {
          announcement_id?: string;
          read_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey";
            columns: ["announcement_id"];
            isOneToOne: false;
            referencedRelation: "announcements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcement_reads_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          audience_group_ids: string[];
          audience_roles: string[];
          audience_type: string;
          body_html: string;
          campus_id: string | null;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          group_id: string | null;
          id: string;
          publish_at: string;
          push_sent_at: string | null;
          push_sent_count: number;
          title: string;
          updated_at: string;
        };
        Insert: {
          audience_group_ids?: string[];
          audience_roles?: string[];
          audience_type?: string;
          body_html?: string;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          group_id?: string | null;
          id?: string;
          publish_at?: string;
          push_sent_at?: string | null;
          push_sent_count?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          audience_group_ids?: string[];
          audience_roles?: string[];
          audience_type?: string;
          body_html?: string;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          group_id?: string | null;
          id?: string;
          publish_at?: string;
          push_sent_at?: string | null;
          push_sent_count?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcements_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcements_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
        ];
      };
      app_settings: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: string | null;
        };
        Insert: {
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string | null;
        };
        Update: {
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string | null;
        };
        Relationships: [];
      };
      assistance_requests: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          is_confidential: boolean;
          kind: Database["public"]["Enums"]["assistance_kind"];
          notified_at: string | null;
          resolved_at: string | null;
          staff_notes: string | null;
          status: Database["public"]["Enums"]["assistance_status"];
          subject: string;
          submitter_email: string | null;
          submitter_name: string;
          submitter_phone: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          is_confidential?: boolean;
          kind: Database["public"]["Enums"]["assistance_kind"];
          notified_at?: string | null;
          resolved_at?: string | null;
          staff_notes?: string | null;
          status?: Database["public"]["Enums"]["assistance_status"];
          subject: string;
          submitter_email?: string | null;
          submitter_name: string;
          submitter_phone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          is_confidential?: boolean;
          kind?: Database["public"]["Enums"]["assistance_kind"];
          notified_at?: string | null;
          resolved_at?: string | null;
          staff_notes?: string | null;
          status?: Database["public"]["Enums"]["assistance_status"];
          subject?: string;
          submitter_email?: string | null;
          submitter_name?: string;
          submitter_phone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      authorized_pickups: {
        Row: {
          child_id: string;
          created_at: string;
          id: string;
          name: string;
          phone: string | null;
          photo_url: string | null;
          relationship: string | null;
        };
        Insert: {
          child_id: string;
          created_at?: string;
          id?: string;
          name: string;
          phone?: string | null;
          photo_url?: string | null;
          relationship?: string | null;
        };
        Update: {
          child_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          phone?: string | null;
          photo_url?: string | null;
          relationship?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "authorized_pickups_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "authorized_pickups_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
        ];
      };
      background_check_request_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          external_id: string | null;
          from_status: string | null;
          id: string;
          note: string | null;
          request_id: string;
          source: string;
          to_status: string | null;
        };
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          from_status?: string | null;
          id?: string;
          note?: string | null;
          request_id: string;
          source?: string;
          to_status?: string | null;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          from_status?: string | null;
          id?: string;
          note?: string | null;
          request_id?: string;
          source?: string;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "background_check_request_events_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "background_check_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      background_check_requests: {
        Row: {
          cancelled_at: string | null;
          completed_at: string | null;
          completed_on: string | null;
          consent_form_id: string | null;
          consent_sent_at: string | null;
          consent_signed_at: string | null;
          consent_submission_id: string | null;
          consent_token: string | null;
          contact_id: string;
          created_at: string;
          expires_on: string | null;
          id: string;
          last_nudged_at: string | null;
          notes: string | null;
          provider: string | null;
          provider_reference: string | null;
          requested_at: string;
          requested_by: string | null;
          result: string | null;
          result_notes: string | null;
          status: string;
          submitted_at: string | null;
          updated_at: string;
        };
        Insert: {
          cancelled_at?: string | null;
          completed_at?: string | null;
          completed_on?: string | null;
          consent_form_id?: string | null;
          consent_sent_at?: string | null;
          consent_signed_at?: string | null;
          consent_submission_id?: string | null;
          consent_token?: string | null;
          contact_id: string;
          created_at?: string;
          expires_on?: string | null;
          id?: string;
          last_nudged_at?: string | null;
          notes?: string | null;
          provider?: string | null;
          provider_reference?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          result?: string | null;
          result_notes?: string | null;
          status?: string;
          submitted_at?: string | null;
          updated_at?: string;
        };
        Update: {
          cancelled_at?: string | null;
          completed_at?: string | null;
          completed_on?: string | null;
          consent_form_id?: string | null;
          consent_sent_at?: string | null;
          consent_signed_at?: string | null;
          consent_submission_id?: string | null;
          consent_token?: string | null;
          contact_id?: string;
          created_at?: string;
          expires_on?: string | null;
          id?: string;
          last_nudged_at?: string | null;
          notes?: string | null;
          provider?: string | null;
          provider_reference?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          result?: string | null;
          result_notes?: string | null;
          status?: string;
          submitted_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "background_check_requests_consent_form_id_fkey";
            columns: ["consent_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "background_check_requests_consent_submission_id_fkey";
            columns: ["consent_submission_id"];
            isOneToOne: false;
            referencedRelation: "form_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "background_check_requests_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      background_checks: {
        Row: {
          checked_on: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          expires_on: string | null;
          id: string;
          notes: string | null;
          provider: string | null;
          reference: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          checked_on?: string | null;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          expires_on?: string | null;
          id?: string;
          notes?: string | null;
          provider?: string | null;
          reference?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          checked_on?: string | null;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          expires_on?: string | null;
          id?: string;
          notes?: string | null;
          provider?: string | null;
          reference?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "background_checks_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: true;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      blockout_dates: {
        Row: {
          created_at: string;
          ends_on: string;
          id: string;
          person_id: string;
          reason: string | null;
          starts_on: string;
        };
        Insert: {
          created_at?: string;
          ends_on: string;
          id?: string;
          person_id: string;
          reason?: string | null;
          starts_on: string;
        };
        Update: {
          created_at?: string;
          ends_on?: string;
          id?: string;
          person_id?: string;
          reason?: string | null;
          starts_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blockout_dates_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      campaigns: {
        Row: {
          active: boolean;
          campus_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          ends_on: string | null;
          fund: string;
          goal_cents: number;
          id: string;
          is_public: boolean;
          name: string;
          starts_on: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          ends_on?: string | null;
          fund: string;
          goal_cents: number;
          id?: string;
          is_public?: boolean;
          name: string;
          starts_on?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          ends_on?: string | null;
          fund?: string;
          goal_cents?: number;
          id?: string;
          is_public?: boolean;
          name?: string;
          starts_on?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campaigns_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campaigns_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      campuses: {
        Row: {
          address: string | null;
          contact_name: string | null;
          created_at: string;
          email: string | null;
          id: string;
          is_active: boolean;
          name: string;
          phone: string | null;
          service_times: string | null;
          slug: string;
          sort_order: number;
          timezone: string | null;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          phone?: string | null;
          service_times?: string | null;
          slug: string;
          sort_order?: number;
          timezone?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          phone?: string | null;
          service_times?: string | null;
          slug?: string;
          sort_order?: number;
          timezone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      checkin_override_log: {
        Row: {
          child_id: string;
          co_signed_by: string;
          created_at: string;
          id: string;
          performed_by: string;
          reason: string;
          released_to_name: string;
          released_to_relationship: string | null;
          session_id: string;
        };
        Insert: {
          child_id: string;
          co_signed_by: string;
          created_at?: string;
          id?: string;
          performed_by: string;
          reason: string;
          released_to_name: string;
          released_to_relationship?: string | null;
          session_id: string;
        };
        Update: {
          child_id?: string;
          co_signed_by?: string;
          created_at?: string;
          id?: string;
          performed_by?: string;
          reason?: string;
          released_to_name?: string;
          released_to_relationship?: string | null;
          session_id?: string;
        };
        Relationships: [];
      };
      checkin_pending: {
        Row: {
          child_ids: string[];
          code: string;
          confirmed_at: string | null;
          confirmed_by: string | null;
          created_at: string;
          expires_at: string;
          household_id: string | null;
          id: string;
          requested_by: string;
          room_assignments: NonNullable<Json>;
          service_date: string;
          status: string;
          token: string;
        };
        Insert: {
          child_ids: string[];
          code: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          expires_at: string;
          household_id?: string | null;
          id?: string;
          requested_by: string;
          room_assignments?: NonNullable<Json>;
          service_date: string;
          status?: string;
          token: string;
        };
        Update: {
          child_ids?: string[];
          code?: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          expires_at?: string;
          household_id?: string | null;
          id?: string;
          requested_by?: string;
          room_assignments?: NonNullable<Json>;
          service_date?: string;
          status?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checkin_pending_confirmed_by_fkey";
            columns: ["confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_pending_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_pending_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      checkin_rooms: {
        Row: {
          active: boolean;
          campus_id: string | null;
          capacity: number | null;
          created_at: string;
          description: string | null;
          id: string;
          max_age_months: number | null;
          min_age_months: number | null;
          name: string;
          sort_order: number;
        };
        Insert: {
          active?: boolean;
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          max_age_months?: number | null;
          min_age_months?: number | null;
          name: string;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          max_age_months?: number | null;
          min_age_months?: number | null;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "checkin_rooms_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      checkin_sessions: {
        Row: {
          campus_id: string | null;
          checked_in_at: string;
          checked_in_by: string | null;
          checked_out_at: string | null;
          checked_out_by: string | null;
          checked_out_to: string | null;
          child_id: string;
          id: string;
          imported: boolean;
          notes: string | null;
          override: boolean;
          room_id: string;
          security_code: string;
          service_date: string;
          source_id: string | null;
          source_system: string | null;
          status: string;
        };
        Insert: {
          campus_id?: string | null;
          checked_in_at?: string;
          checked_in_by?: string | null;
          checked_out_at?: string | null;
          checked_out_by?: string | null;
          checked_out_to?: string | null;
          child_id: string;
          id?: string;
          imported?: boolean;
          notes?: string | null;
          override?: boolean;
          room_id: string;
          security_code: string;
          service_date?: string;
          source_id?: string | null;
          source_system?: string | null;
          status?: string;
        };
        Update: {
          campus_id?: string | null;
          checked_in_at?: string;
          checked_in_by?: string | null;
          checked_out_at?: string | null;
          checked_out_by?: string | null;
          checked_out_to?: string | null;
          child_id?: string;
          id?: string;
          imported?: boolean;
          notes?: string | null;
          override?: boolean;
          room_id?: string;
          security_code?: string;
          service_date?: string;
          source_id?: string | null;
          source_system?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checkin_sessions_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_sessions_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_sessions_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "checkin_sessions_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "checkin_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      child_link_requests: {
        Row: {
          child_id: string;
          created_at: string;
          decided_at: string | null;
          id: string;
          invite_sent_at: string | null;
          relationship: string | null;
          requester_id: string;
          status: string;
          target_email: string | null;
          target_first_name: string | null;
          target_last_name: string | null;
          target_profile_id: string | null;
          updated_at: string;
        };
        Insert: {
          child_id: string;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          invite_sent_at?: string | null;
          relationship?: string | null;
          requester_id: string;
          status?: string;
          target_email?: string | null;
          target_first_name?: string | null;
          target_last_name?: string | null;
          target_profile_id?: string | null;
          updated_at?: string;
        };
        Update: {
          child_id?: string;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          invite_sent_at?: string | null;
          relationship?: string | null;
          requester_id?: string;
          status?: string;
          target_email?: string | null;
          target_first_name?: string | null;
          target_last_name?: string | null;
          target_profile_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "child_link_requests_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "child_link_requests_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
        ];
      };
      child_parents: {
        Row: {
          child_id: string;
          confirmed_by: string | null;
          created_at: string;
          id: string;
          parent_id: string;
          relationship: string | null;
          requested_by: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          child_id: string;
          confirmed_by?: string | null;
          created_at?: string;
          id?: string;
          parent_id: string;
          relationship?: string | null;
          requested_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          child_id?: string;
          confirmed_by?: string | null;
          created_at?: string;
          id?: string;
          parent_id?: string;
          relationship?: string | null;
          requested_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "child_parents_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "child_parents_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
        ];
      };
      communication_preferences: {
        Row: {
          email_all: boolean;
          email_newsletter: boolean;
          email_prayer_requests: boolean;
          email_program_updates: boolean;
          push_all: boolean;
          push_announcements: boolean;
          push_checkin: boolean;
          push_group_updates: boolean;
          push_serve: boolean;
          push_staff: boolean;
          sms_all: boolean;
          sms_prayer_requests: boolean;
          sms_program_updates: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          email_all?: boolean;
          email_newsletter?: boolean;
          email_prayer_requests?: boolean;
          email_program_updates?: boolean;
          push_all?: boolean;
          push_announcements?: boolean;
          push_checkin?: boolean;
          push_group_updates?: boolean;
          push_serve?: boolean;
          push_staff?: boolean;
          sms_all?: boolean;
          sms_prayer_requests?: boolean;
          sms_program_updates?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          email_all?: boolean;
          email_newsletter?: boolean;
          email_prayer_requests?: boolean;
          email_program_updates?: boolean;
          push_all?: boolean;
          push_announcements?: boolean;
          push_checkin?: boolean;
          push_group_updates?: boolean;
          push_serve?: boolean;
          push_staff?: boolean;
          sms_all?: boolean;
          sms_prayer_requests?: boolean;
          sms_program_updates?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      contact_activity: {
        Row: {
          activity_type: string;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
        };
        Insert: {
          activity_type: string;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
        };
        Update: {
          activity_type?: string;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_activity_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_tags: {
        Row: {
          contact_id: string;
          tag_id: string;
        };
        Insert: {
          contact_id: string;
          tag_id: string;
        };
        Update: {
          contact_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_tags_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          address: string | null;
          contact_type: Database["public"]["Enums"]["contact_type"];
          created_at: string;
          created_by: string | null;
          do_not_call: boolean;
          do_not_mail: boolean;
          email: string | null;
          first_name: string;
          id: string;
          last_name: string | null;
          newsletter_opt_in: boolean;
          notes: string | null;
          opted_out_sms: boolean;
          phone: string | null;
          primary_campus_id: string | null;
          sms_consent_at: string | null;
          sms_consent_source: string | null;
          sms_consent_text: string | null;
          source: string | null;
          source_id: string | null;
          source_system: string | null;
          unsubscribed_email: boolean;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          contact_type?: Database["public"]["Enums"]["contact_type"];
          created_at?: string;
          created_by?: string | null;
          do_not_call?: boolean;
          do_not_mail?: boolean;
          email?: string | null;
          first_name: string;
          id?: string;
          last_name?: string | null;
          newsletter_opt_in?: boolean;
          notes?: string | null;
          opted_out_sms?: boolean;
          phone?: string | null;
          primary_campus_id?: string | null;
          sms_consent_at?: string | null;
          sms_consent_source?: string | null;
          sms_consent_text?: string | null;
          source?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          unsubscribed_email?: boolean;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          contact_type?: Database["public"]["Enums"]["contact_type"];
          created_at?: string;
          created_by?: string | null;
          do_not_call?: boolean;
          do_not_mail?: boolean;
          email?: string | null;
          first_name?: string;
          id?: string;
          last_name?: string | null;
          newsletter_opt_in?: boolean;
          notes?: string | null;
          opted_out_sms?: boolean;
          phone?: string | null;
          primary_campus_id?: string | null;
          sms_consent_at?: string | null;
          sms_consent_source?: string | null;
          sms_consent_text?: string | null;
          source?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          unsubscribed_email?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_primary_campus_id_fkey";
            columns: ["primary_campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_field_definitions: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          entity: string;
          help_text: string | null;
          id: string;
          key: string;
          label: string;
          options: NonNullable<Json>;
          required: boolean;
          sort_order: number;
          type: string;
          updated_at: string;
          visibility: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          entity: string;
          help_text?: string | null;
          id?: string;
          key: string;
          label: string;
          options?: NonNullable<Json>;
          required?: boolean;
          sort_order?: number;
          type: string;
          updated_at?: string;
          visibility?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          entity?: string;
          help_text?: string | null;
          id?: string;
          key?: string;
          label?: string;
          options?: NonNullable<Json>;
          required?: boolean;
          sort_order?: number;
          type?: string;
          updated_at?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "custom_field_definitions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_field_values: {
        Row: {
          definition_id: string;
          entity_id: string;
          id: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        Insert: {
          definition_id: string;
          entity_id: string;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
        };
        Update: {
          definition_id?: string;
          entity_id?: string;
          id?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "custom_field_values_definition_id_fkey";
            columns: ["definition_id"];
            isOneToOne: false;
            referencedRelation: "custom_field_definitions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "custom_field_values_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      donations: {
        Row: {
          amount_cents: number;
          batch_id: string | null;
          campaign_id: string | null;
          campus_id: string | null;
          check_number: string | null;
          contact_id: string | null;
          created_at: string;
          donated_at: string;
          donor_email: string | null;
          donor_name: string;
          donor_phone: string | null;
          failure_reason: string | null;
          fund: string;
          id: string;
          is_recurring: boolean;
          notes: string | null;
          payment_method: string | null;
          receipt_sent_at: string | null;
          source_id: string | null;
          source_system: string | null;
          status: string;
          status_changed_at: string | null;
          stripe_payment_intent_id: string | null;
          stripe_subscription_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          amount_cents: number;
          batch_id?: string | null;
          campaign_id?: string | null;
          campus_id?: string | null;
          check_number?: string | null;
          contact_id?: string | null;
          created_at?: string;
          donated_at?: string;
          donor_email?: string | null;
          donor_name: string;
          donor_phone?: string | null;
          failure_reason?: string | null;
          fund?: string;
          id?: string;
          is_recurring?: boolean;
          notes?: string | null;
          payment_method?: string | null;
          receipt_sent_at?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          status?: string;
          status_changed_at?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          batch_id?: string | null;
          campaign_id?: string | null;
          campus_id?: string | null;
          check_number?: string | null;
          contact_id?: string | null;
          created_at?: string;
          donated_at?: string;
          donor_email?: string | null;
          donor_name?: string;
          donor_phone?: string | null;
          failure_reason?: string | null;
          fund?: string;
          id?: string;
          is_recurring?: boolean;
          notes?: string | null;
          payment_method?: string | null;
          receipt_sent_at?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          status?: string;
          status_changed_at?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "donations_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "giving_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donations_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donations_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donations_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      email_messages: {
        Row: {
          body_preview: string;
          created_at: string;
          error_message: string | null;
          html: string;
          id: string;
          resend_id: string | null;
          sent_by: string | null;
          status: string;
          subject: string;
          to_email: string;
          to_name: string | null;
        };
        Insert: {
          body_preview: string;
          created_at?: string;
          error_message?: string | null;
          html: string;
          id?: string;
          resend_id?: string | null;
          sent_by?: string | null;
          status: string;
          subject: string;
          to_email: string;
          to_name?: string | null;
        };
        Update: {
          body_preview?: string;
          created_at?: string;
          error_message?: string | null;
          html?: string;
          id?: string;
          resend_id?: string | null;
          sent_by?: string | null;
          status?: string;
          subject?: string;
          to_email?: string;
          to_name?: string | null;
        };
        Relationships: [];
      };
      email_send_log: {
        Row: {
          created_at: string;
          error_message: string | null;
          id: string;
          message_id: string | null;
          metadata: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Insert: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Update: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email?: string;
          status?: string;
          template_name?: string;
        };
        Relationships: [];
      };
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number;
          batch_size: number;
          id: number;
          retry_after_until: string | null;
          send_delay_ms: number;
          transactional_email_ttl_minutes: number;
          updated_at: string;
        };
        Insert: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Update: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          html: string;
          id: string;
          name: string;
          subject: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          html: string;
          id?: string;
          name: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          html?: string;
          id?: string;
          name?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_unsubscribe_tokens: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          token: string;
          used_at: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          token: string;
          used_at?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          token?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      email_unsubscribes: {
        Row: {
          created_at: string;
          email: string;
          token: string;
          unsubscribed_at: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          token: string;
          unsubscribed_at?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          token?: string;
          unsubscribed_at?: string | null;
        };
        Relationships: [];
      };
      event_overrides: {
        Row: {
          cancelled: boolean;
          created_at: string;
          description: string | null;
          duration_minutes: number | null;
          event_id: string;
          id: string;
          location: string | null;
          occurrence_date: string;
          starts_at: string | null;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          cancelled?: boolean;
          created_at?: string;
          description?: string | null;
          duration_minutes?: number | null;
          event_id: string;
          id?: string;
          location?: string | null;
          occurrence_date: string;
          starts_at?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          cancelled?: boolean;
          created_at?: string;
          description?: string | null;
          duration_minutes?: number | null;
          event_id?: string;
          id?: string;
          location?: string | null;
          occurrence_date?: string;
          starts_at?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_overrides_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
        ];
      };
      event_promo_codes: {
        Row: {
          code: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          kind: string;
          max_uses: number | null;
          settings_id: string;
          times_used: number;
          value: number;
        };
        Insert: {
          code: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          kind: string;
          max_uses?: number | null;
          settings_id: string;
          times_used?: number;
          value?: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          kind?: string;
          max_uses?: number | null;
          settings_id?: string;
          times_used?: number;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "event_promo_codes_settings_id_fkey";
            columns: ["settings_id"];
            isOneToOne: false;
            referencedRelation: "event_registration_settings";
            referencedColumns: ["id"];
          },
        ];
      };
      event_registration_attendees: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          notes: string | null;
          person_id: string | null;
          registration_id: string;
          ticket_type_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          notes?: string | null;
          person_id?: string | null;
          registration_id: string;
          ticket_type_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string | null;
          person_id?: string | null;
          registration_id?: string;
          ticket_type_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_registration_attendees_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_attendees_registration_id_fkey";
            columns: ["registration_id"];
            isOneToOne: false;
            referencedRelation: "event_registrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_attendees_ticket_type_id_fkey";
            columns: ["ticket_type_id"];
            isOneToOne: false;
            referencedRelation: "event_ticket_types";
            referencedColumns: ["id"];
          },
        ];
      };
      event_registration_holds: {
        Row: {
          amount_cents: number;
          created_at: string;
          created_by: string | null;
          event_id: string;
          expires_at: string;
          id: string;
          payload: NonNullable<Json>;
          quantity: number;
          released_at: string | null;
          settings_id: string;
          stripe_checkout_session_id: string | null;
          ticket_type_id: string | null;
        };
        Insert: {
          amount_cents?: number;
          created_at?: string;
          created_by?: string | null;
          event_id: string;
          expires_at: string;
          id?: string;
          payload?: NonNullable<Json>;
          quantity?: number;
          released_at?: string | null;
          settings_id: string;
          stripe_checkout_session_id?: string | null;
          ticket_type_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          created_by?: string | null;
          event_id?: string;
          expires_at?: string;
          id?: string;
          payload?: NonNullable<Json>;
          quantity?: number;
          released_at?: string | null;
          settings_id?: string;
          stripe_checkout_session_id?: string | null;
          ticket_type_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_registration_holds_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_holds_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_holds_settings_id_fkey";
            columns: ["settings_id"];
            isOneToOne: false;
            referencedRelation: "event_registration_settings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_holds_ticket_type_id_fkey";
            columns: ["ticket_type_id"];
            isOneToOne: false;
            referencedRelation: "event_ticket_types";
            referencedColumns: ["id"];
          },
        ];
      };
      event_registration_settings: {
        Row: {
          allow_self_cancel: boolean;
          audience: string;
          audience_group_id: string | null;
          cancellation_policy: string | null;
          capacity: number | null;
          closes_at: string | null;
          confirmation_message: string | null;
          created_at: string;
          created_by: string | null;
          event_id: string;
          form_id: string | null;
          id: string;
          is_open: boolean;
          max_per_registration: number;
          opens_at: string | null;
          registration_mode: string;
          requires_payment: boolean;
          updated_at: string;
          waitlist_enabled: boolean;
        };
        Insert: {
          allow_self_cancel?: boolean;
          audience?: string;
          audience_group_id?: string | null;
          cancellation_policy?: string | null;
          capacity?: number | null;
          closes_at?: string | null;
          confirmation_message?: string | null;
          created_at?: string;
          created_by?: string | null;
          event_id: string;
          form_id?: string | null;
          id?: string;
          is_open?: boolean;
          max_per_registration?: number;
          opens_at?: string | null;
          registration_mode?: string;
          requires_payment?: boolean;
          updated_at?: string;
          waitlist_enabled?: boolean;
        };
        Update: {
          allow_self_cancel?: boolean;
          audience?: string;
          audience_group_id?: string | null;
          cancellation_policy?: string | null;
          capacity?: number | null;
          closes_at?: string | null;
          confirmation_message?: string | null;
          created_at?: string;
          created_by?: string | null;
          event_id?: string;
          form_id?: string | null;
          id?: string;
          is_open?: boolean;
          max_per_registration?: number;
          opens_at?: string | null;
          registration_mode?: string;
          requires_payment?: boolean;
          updated_at?: string;
          waitlist_enabled?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "event_registration_settings_audience_group_id_fkey";
            columns: ["audience_group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_settings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_settings_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registration_settings_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      event_registrations: {
        Row: {
          amount_due_cents: number;
          amount_paid_cents: number;
          campus_id: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          checked_in_at: string | null;
          checked_in_by: string | null;
          checkin_token: string;
          contact_email: string | null;
          contact_name: string;
          contact_phone: string | null;
          created_at: string;
          discount_cents: number;
          event_id: string;
          form_submission_id: string | null;
          household_id: string | null;
          id: string;
          is_deposit: boolean;
          notes: string | null;
          person_id: string | null;
          promo_code: string | null;
          quantity: number;
          refunded_at: string | null;
          refunded_cents: number;
          registered_by: string | null;
          settings_id: string;
          status: string;
          stripe_checkout_session_id: string | null;
          stripe_payment_intent_id: string | null;
          ticket_type_id: string | null;
          updated_at: string;
          waitlist_position: number | null;
        };
        Insert: {
          amount_due_cents?: number;
          amount_paid_cents?: number;
          campus_id?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          checked_in_at?: string | null;
          checked_in_by?: string | null;
          checkin_token?: string;
          contact_email?: string | null;
          contact_name: string;
          contact_phone?: string | null;
          created_at?: string;
          discount_cents?: number;
          event_id: string;
          form_submission_id?: string | null;
          household_id?: string | null;
          id?: string;
          is_deposit?: boolean;
          notes?: string | null;
          person_id?: string | null;
          promo_code?: string | null;
          quantity?: number;
          refunded_at?: string | null;
          refunded_cents?: number;
          registered_by?: string | null;
          settings_id: string;
          status?: string;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          ticket_type_id?: string | null;
          updated_at?: string;
          waitlist_position?: number | null;
        };
        Update: {
          amount_due_cents?: number;
          amount_paid_cents?: number;
          campus_id?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          checked_in_at?: string | null;
          checked_in_by?: string | null;
          checkin_token?: string;
          contact_email?: string | null;
          contact_name?: string;
          contact_phone?: string | null;
          created_at?: string;
          discount_cents?: number;
          event_id?: string;
          form_submission_id?: string | null;
          household_id?: string | null;
          id?: string;
          is_deposit?: boolean;
          notes?: string | null;
          person_id?: string | null;
          promo_code?: string | null;
          quantity?: number;
          refunded_at?: string | null;
          refunded_cents?: number;
          registered_by?: string | null;
          settings_id?: string;
          status?: string;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          ticket_type_id?: string | null;
          updated_at?: string;
          waitlist_position?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_registrations_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_checked_in_by_fkey";
            columns: ["checked_in_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_form_submission_id_fkey";
            columns: ["form_submission_id"];
            isOneToOne: false;
            referencedRelation: "form_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_registered_by_fkey";
            columns: ["registered_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_settings_id_fkey";
            columns: ["settings_id"];
            isOneToOne: false;
            referencedRelation: "event_registration_settings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_registrations_ticket_type_id_fkey";
            columns: ["ticket_type_id"];
            isOneToOne: false;
            referencedRelation: "event_ticket_types";
            referencedColumns: ["id"];
          },
        ];
      };
      event_rsvps: {
        Row: {
          created_at: string;
          event_id: string;
          guests: number;
          id: string;
          note: string | null;
          occurrence_date: string | null;
          person_id: string;
          response: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          event_id: string;
          guests?: number;
          id?: string;
          note?: string | null;
          occurrence_date?: string | null;
          person_id: string;
          response?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
          guests?: number;
          id?: string;
          note?: string | null;
          occurrence_date?: string | null;
          person_id?: string;
          response?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_rsvps_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_ticket_types: {
        Row: {
          available_from: string | null;
          available_until: string | null;
          capacity: number | null;
          created_at: string;
          deposit_cents: number | null;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          price_cents: number;
          settings_id: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          available_from?: string | null;
          available_until?: string | null;
          capacity?: number | null;
          created_at?: string;
          deposit_cents?: number | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          price_cents?: number;
          settings_id: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          available_from?: string | null;
          available_until?: string | null;
          capacity?: number | null;
          created_at?: string;
          deposit_cents?: number | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          price_cents?: number;
          settings_id?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_ticket_types_settings_id_fkey";
            columns: ["settings_id"];
            isOneToOne: false;
            referencedRelation: "event_registration_settings";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          all_day: boolean;
          campus_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          duration_minutes: number;
          ends_at: string | null;
          event_type: string;
          group_id: string | null;
          id: string;
          is_service: boolean;
          location: string | null;
          published: boolean;
          recurrence: Database["public"]["Enums"]["event_recurrence"];
          recurrence_count: number | null;
          recurrence_rule: Json | null;
          recurrence_until: string | null;
          registration_deadline: string | null;
          registration_mode: string;
          registration_url: string | null;
          starts_at: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          all_day?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          duration_minutes?: number;
          ends_at?: string | null;
          event_type?: string;
          group_id?: string | null;
          id?: string;
          is_service?: boolean;
          location?: string | null;
          published?: boolean;
          recurrence?: Database["public"]["Enums"]["event_recurrence"];
          recurrence_count?: number | null;
          recurrence_rule?: Json | null;
          recurrence_until?: string | null;
          registration_deadline?: string | null;
          registration_mode?: string;
          registration_url?: string | null;
          starts_at: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          all_day?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          duration_minutes?: number;
          ends_at?: string | null;
          event_type?: string;
          group_id?: string | null;
          id?: string;
          is_service?: boolean;
          location?: string | null;
          published?: boolean;
          recurrence?: Database["public"]["Enums"]["event_recurrence"];
          recurrence_count?: number | null;
          recurrence_rule?: Json | null;
          recurrence_until?: string | null;
          registration_deadline?: string | null;
          registration_mode?: string;
          registration_url?: string | null;
          starts_at?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
        ];
      };
      facilities: {
        Row: {
          capacity: number | null;
          created_at: string;
          description: string | null;
          display_order: number;
          id: string;
          is_active: boolean;
          name: string;
          rental_fee_cents: number | null;
          updated_at: string;
        };
        Insert: {
          capacity?: number | null;
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          name: string;
          rental_fee_cents?: number | null;
          updated_at?: string;
        };
        Update: {
          capacity?: number | null;
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          rental_fee_cents?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      facility_bookings: {
        Row: {
          created_at: string;
          facility_id: string;
          id: string;
          notes: string | null;
          source_id: string;
          source_type: string;
        };
        Insert: {
          created_at?: string;
          facility_id: string;
          id?: string;
          notes?: string | null;
          source_id: string;
          source_type: string;
        };
        Update: {
          created_at?: string;
          facility_id?: string;
          id?: string;
          notes?: string | null;
          source_id?: string;
          source_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "facility_bookings_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      facility_rental_requests: {
        Row: {
          attendee_count: number | null;
          created_at: string;
          emailed: boolean;
          ends_at: string;
          facility_id: string | null;
          facility_name_snapshot: string | null;
          id: string;
          message: string | null;
          organization: string | null;
          purpose: string | null;
          requester_email: string;
          requester_name: string;
          requester_phone: string | null;
          reservation_id: string | null;
          staff_notes: string | null;
          starts_at: string;
          status: Database["public"]["Enums"]["rental_request_status"];
          updated_at: string;
        };
        Insert: {
          attendee_count?: number | null;
          created_at?: string;
          emailed?: boolean;
          ends_at: string;
          facility_id?: string | null;
          facility_name_snapshot?: string | null;
          id?: string;
          message?: string | null;
          organization?: string | null;
          purpose?: string | null;
          requester_email: string;
          requester_name: string;
          requester_phone?: string | null;
          reservation_id?: string | null;
          staff_notes?: string | null;
          starts_at: string;
          status?: Database["public"]["Enums"]["rental_request_status"];
          updated_at?: string;
        };
        Update: {
          attendee_count?: number | null;
          created_at?: string;
          emailed?: boolean;
          ends_at?: string;
          facility_id?: string | null;
          facility_name_snapshot?: string | null;
          id?: string;
          message?: string | null;
          organization?: string | null;
          purpose?: string | null;
          requester_email?: string;
          requester_name?: string;
          requester_phone?: string | null;
          reservation_id?: string | null;
          staff_notes?: string | null;
          starts_at?: string;
          status?: Database["public"]["Enums"]["rental_request_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "facility_rental_requests_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "facility_rental_requests_reservation_id_fkey";
            columns: ["reservation_id"];
            isOneToOne: false;
            referencedRelation: "facility_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "facility_rental_requests_reservation_id_fkey";
            columns: ["reservation_id"];
            isOneToOne: false;
            referencedRelation: "facility_reservations";
            referencedColumns: ["id"];
          },
        ];
      };
      facility_reservations: {
        Row: {
          attendee_count: number | null;
          created_at: string;
          created_by: string | null;
          ends_at: string;
          facility_id: string;
          id: string;
          internal_notes: string | null;
          organization: string | null;
          purpose: string | null;
          recurrence_rule: Json | null;
          requester_email: string | null;
          requester_name: string;
          requester_phone: string | null;
          source: Database["public"]["Enums"]["reservation_source"];
          starts_at: string;
          status: Database["public"]["Enums"]["reservation_status"];
          title: string;
          updated_at: string;
        };
        Insert: {
          attendee_count?: number | null;
          created_at?: string;
          created_by?: string | null;
          ends_at: string;
          facility_id: string;
          id?: string;
          internal_notes?: string | null;
          organization?: string | null;
          purpose?: string | null;
          recurrence_rule?: Json | null;
          requester_email?: string | null;
          requester_name: string;
          requester_phone?: string | null;
          source?: Database["public"]["Enums"]["reservation_source"];
          starts_at: string;
          status?: Database["public"]["Enums"]["reservation_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          attendee_count?: number | null;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string;
          facility_id?: string;
          id?: string;
          internal_notes?: string | null;
          organization?: string | null;
          purpose?: string | null;
          recurrence_rule?: Json | null;
          requester_email?: string | null;
          requester_name?: string;
          requester_phone?: string | null;
          source?: Database["public"]["Enums"]["reservation_source"];
          starts_at?: string;
          status?: Database["public"]["Enums"]["reservation_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "facility_reservations_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
      form_fields: {
        Row: {
          created_at: string;
          form_id: string;
          help_text: string | null;
          id: string;
          key: string;
          label: string;
          map_to: string | null;
          options: NonNullable<Json>;
          placeholder: string | null;
          required: boolean;
          sort_order: number;
          type: string;
        };
        Insert: {
          created_at?: string;
          form_id: string;
          help_text?: string | null;
          id?: string;
          key: string;
          label: string;
          map_to?: string | null;
          options?: NonNullable<Json>;
          placeholder?: string | null;
          required?: boolean;
          sort_order?: number;
          type: string;
        };
        Update: {
          created_at?: string;
          form_id?: string;
          help_text?: string | null;
          id?: string;
          key?: string;
          label?: string;
          map_to?: string | null;
          options?: NonNullable<Json>;
          placeholder?: string | null;
          required?: boolean;
          sort_order?: number;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_fields_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_submissions: {
        Row: {
          contact_id: string | null;
          created_at: string;
          form_id: string;
          id: string;
          ip_hash: string | null;
          payload: NonNullable<Json>;
          submitted_by: string | null;
        };
        Insert: {
          contact_id?: string | null;
          created_at?: string;
          form_id: string;
          id?: string;
          ip_hash?: string | null;
          payload?: NonNullable<Json>;
          submitted_by?: string | null;
        };
        Update: {
          contact_id?: string | null;
          created_at?: string;
          form_id?: string;
          id?: string;
          ip_hash?: string | null;
          payload?: NonNullable<Json>;
          submitted_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "form_submissions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_submissions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      forms: {
        Row: {
          campus_id: string | null;
          closes_at: string | null;
          confirmation_message: string | null;
          create_contact: boolean;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          login_required: boolean;
          notify_emails: string[];
          notify_staff_user_ids: string[];
          opens_at: string | null;
          show_in_app: boolean;
          slug: string;
          status: string;
          submission_limit: number | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          campus_id?: string | null;
          closes_at?: string | null;
          confirmation_message?: string | null;
          create_contact?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          login_required?: boolean;
          notify_emails?: string[];
          notify_staff_user_ids?: string[];
          opens_at?: string | null;
          show_in_app?: boolean;
          slug: string;
          status?: string;
          submission_limit?: number | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          closes_at?: string | null;
          confirmation_message?: string | null;
          create_contact?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          login_required?: boolean;
          notify_emails?: string[];
          notify_staff_user_ids?: string[];
          opens_at?: string | null;
          show_in_app?: boolean;
          slug?: string;
          status?: string;
          submission_limit?: number | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "forms_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "forms_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      friend_invites: {
        Row: {
          created_at: string;
          email: string;
          first_name: string;
          id: string;
          inviter_id: string;
          last_name: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          first_name: string;
          id?: string;
          inviter_id: string;
          last_name: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          first_name?: string;
          id?: string;
          inviter_id?: string;
          last_name?: string;
          status?: string;
        };
        Relationships: [];
      };
      giving_batches: {
        Row: {
          batch_date: string;
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          created_by: string | null;
          expected_total_cents: number | null;
          history: NonNullable<Json>;
          id: string;
          name: string;
          notes: string | null;
          reopen_count: number;
          reopened_at: string | null;
          reopened_by: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          batch_date?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_total_cents?: number | null;
          history?: NonNullable<Json>;
          id?: string;
          name: string;
          notes?: string | null;
          reopen_count?: number;
          reopened_at?: string | null;
          reopened_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          batch_date?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_total_cents?: number | null;
          history?: NonNullable<Json>;
          id?: string;
          name?: string;
          notes?: string | null;
          reopen_count?: number;
          reopened_at?: string | null;
          reopened_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "giving_batches_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "giving_batches_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "giving_batches_reopened_by_fkey";
            columns: ["reopened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_attendance: {
        Row: {
          id: string;
          meeting_id: string;
          person_id: string;
          present: boolean;
          recorded_at: string;
          recorded_by: string | null;
        };
        Insert: {
          id?: string;
          meeting_id: string;
          person_id: string;
          present?: boolean;
          recorded_at?: string;
          recorded_by?: string | null;
        };
        Update: {
          id?: string;
          meeting_id?: string;
          person_id?: string;
          present?: boolean;
          recorded_at?: string;
          recorded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "group_attendance_meeting_id_fkey";
            columns: ["meeting_id"];
            isOneToOne: false;
            referencedRelation: "group_meetings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_attendance_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_attendance_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_join_requests: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          group_id: string;
          id: string;
          message: string | null;
          person_id: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          group_id: string;
          id?: string;
          message?: string | null;
          person_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          group_id?: string;
          id?: string;
          message?: string | null;
          person_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_join_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_join_requests_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_join_requests_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      group_meetings: {
        Row: {
          created_at: string;
          created_by: string | null;
          group_id: string;
          id: string;
          meets_at: string;
          notes: string | null;
          title: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          group_id: string;
          id?: string;
          meets_at: string;
          notes?: string | null;
          title?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          group_id?: string;
          id?: string;
          meets_at?: string;
          notes?: string | null;
          title?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "group_meetings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_meetings_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
        ];
      };
      group_members: {
        Row: {
          added_by: string | null;
          group_id: string;
          id: string;
          joined_at: string;
          person_id: string;
          role: string;
          status: string;
        };
        Insert: {
          added_by?: string | null;
          group_id: string;
          id?: string;
          joined_at?: string;
          person_id: string;
          role?: string;
          status?: string;
        };
        Update: {
          added_by?: string | null;
          group_id?: string;
          id?: string;
          joined_at?: string;
          person_id?: string;
          role?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_members_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_members_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "group_members_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      groups: {
        Row: {
          campus_id: string | null;
          capacity: number | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          group_type: string | null;
          id: string;
          image_url: string | null;
          is_open: boolean;
          is_public: boolean;
          location: string | null;
          meeting_day: number | null;
          meeting_schedule: string | null;
          meeting_time: string | null;
          name: string;
          slug: string;
          source_id: string | null;
          source_system: string | null;
          updated_at: string;
        };
        Insert: {
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          group_type?: string | null;
          id?: string;
          image_url?: string | null;
          is_open?: boolean;
          is_public?: boolean;
          location?: string | null;
          meeting_day?: number | null;
          meeting_schedule?: string | null;
          meeting_time?: string | null;
          name: string;
          slug: string;
          source_id?: string | null;
          source_system?: string | null;
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          group_type?: string | null;
          id?: string;
          image_url?: string | null;
          is_open?: boolean;
          is_public?: boolean;
          location?: string | null;
          meeting_day?: number | null;
          meeting_schedule?: string | null;
          meeting_time?: string | null;
          name?: string;
          slug?: string;
          source_id?: string | null;
          source_system?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "groups_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "groups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      household_members: {
        Row: {
          active: boolean;
          affiliation: Database["public"]["Enums"]["affiliation_status"];
          allergies: string | null;
          card_token: string | null;
          created_at: string;
          created_by: string | null;
          date_of_birth: string | null;
          email: string | null;
          first_name: string | null;
          gender: string | null;
          household_id: string;
          id: string;
          is_primary: boolean;
          last_name: string | null;
          medical_notes: string | null;
          member_kind: string;
          phone: string | null;
          photo_url: string | null;
          profile_id: string | null;
          source_id: string | null;
          source_system: string | null;
          special_notes: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          affiliation?: Database["public"]["Enums"]["affiliation_status"];
          allergies?: string | null;
          card_token?: string | null;
          created_at?: string;
          created_by?: string | null;
          date_of_birth?: string | null;
          email?: string | null;
          first_name?: string | null;
          gender?: string | null;
          household_id: string;
          id?: string;
          is_primary?: boolean;
          last_name?: string | null;
          medical_notes?: string | null;
          member_kind?: string;
          phone?: string | null;
          photo_url?: string | null;
          profile_id?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          special_notes?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          affiliation?: Database["public"]["Enums"]["affiliation_status"];
          allergies?: string | null;
          card_token?: string | null;
          created_at?: string;
          created_by?: string | null;
          date_of_birth?: string | null;
          email?: string | null;
          first_name?: string | null;
          gender?: string | null;
          household_id?: string;
          id?: string;
          is_primary?: boolean;
          last_name?: string | null;
          medical_notes?: string | null;
          member_kind?: string;
          phone?: string | null;
          photo_url?: string | null;
          profile_id?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          special_notes?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "household_members_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      households: {
        Row: {
          address_display: string | null;
          address_normalized: string | null;
          created_at: string;
          id: string;
          name: string | null;
          primary_member_id: string | null;
          secondary_member_id: string | null;
          sort_name: string | null;
          source_id: string | null;
          source_system: string | null;
          updated_at: string;
        };
        Insert: {
          address_display?: string | null;
          address_normalized?: string | null;
          created_at?: string;
          id?: string;
          name?: string | null;
          primary_member_id?: string | null;
          secondary_member_id?: string | null;
          sort_name?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          updated_at?: string;
        };
        Update: {
          address_display?: string | null;
          address_normalized?: string | null;
          created_at?: string;
          id?: string;
          name?: string | null;
          primary_member_id?: string | null;
          secondary_member_id?: string | null;
          sort_name?: string | null;
          source_id?: string | null;
          source_system?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "households_primary_member_id_fkey";
            columns: ["primary_member_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "households_primary_member_id_fkey";
            columns: ["primary_member_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "households_secondary_member_id_fkey";
            columns: ["secondary_member_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "households_secondary_member_id_fkey";
            columns: ["secondary_member_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
        ];
      };
      impersonation_log: {
        Row: {
          actor_id: string;
          ended_at: string | null;
          id: string;
          started_at: string;
          target_id: string;
          user_agent: string | null;
        };
        Insert: {
          actor_id: string;
          ended_at?: string | null;
          id?: string;
          started_at?: string;
          target_id: string;
          user_agent?: string | null;
        };
        Update: {
          actor_id?: string;
          ended_at?: string | null;
          id?: string;
          started_at?: string;
          target_id?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      import_runs: {
        Row: {
          created_at: string;
          created_count: number;
          dry_run: boolean;
          error_count: number;
          errors: NonNullable<Json>;
          file_name: string | null;
          id: string;
          kind: string;
          row_count: number;
          skipped_count: number;
          source_system: string;
          started_by: string | null;
          updated_count: number;
        };
        Insert: {
          created_at?: string;
          created_count?: number;
          dry_run?: boolean;
          error_count?: number;
          errors?: NonNullable<Json>;
          file_name?: string | null;
          id?: string;
          kind: string;
          row_count?: number;
          skipped_count?: number;
          source_system?: string;
          started_by?: string | null;
          updated_count?: number;
        };
        Update: {
          created_at?: string;
          created_count?: number;
          dry_run?: boolean;
          error_count?: number;
          errors?: NonNullable<Json>;
          file_name?: string | null;
          id?: string;
          kind?: string;
          row_count?: number;
          skipped_count?: number;
          source_system?: string;
          started_by?: string | null;
          updated_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "import_runs_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      membership_requests: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          notes: string | null;
          requested_status: Database["public"]["Enums"]["affiliation_status"];
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          notes?: string | null;
          requested_status: Database["public"]["Enums"]["affiliation_status"];
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          notes?: string | null;
          requested_status?: Database["public"]["Enums"]["affiliation_status"];
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notification_recipients: {
        Row: {
          extra_emails: string[];
          forward_to_office: boolean;
          staff_user_ids: string[];
          trigger_key: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          extra_emails?: string[];
          forward_to_office?: boolean;
          staff_user_ids?: string[];
          trigger_key: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          extra_emails?: string[];
          forward_to_office?: boolean;
          staff_user_ids?: string[];
          trigger_key?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      pending_member_approval_emails: {
        Row: {
          created_at: string;
          scheduled_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          scheduled_at: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          scheduled_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      people: {
        Row: {
          bio: string | null;
          categories: Database["public"]["Enums"]["person_category"][];
          category: Database["public"]["Enums"]["person_category"];
          created_at: string;
          created_by: string | null;
          description: string | null;
          display_order: number;
          first_name: string;
          id: string;
          is_active: boolean;
          last_name: string;
          photo_url: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          bio?: string | null;
          categories?: Database["public"]["Enums"]["person_category"][];
          category?: Database["public"]["Enums"]["person_category"];
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          display_order?: number;
          first_name: string;
          id?: string;
          is_active?: boolean;
          last_name: string;
          photo_url?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          bio?: string | null;
          categories?: Database["public"]["Enums"]["person_category"][];
          category?: Database["public"]["Enums"]["person_category"];
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          display_order?: number;
          first_name?: string;
          id?: string;
          is_active?: boolean;
          last_name?: string;
          photo_url?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pledges: {
        Row: {
          amount_cents: number;
          campaign_id: string;
          contact_id: string | null;
          created_at: string;
          created_by: string | null;
          end_on: string | null;
          frequency: string;
          id: string;
          notes: string | null;
          pledger_name: string;
          start_on: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          amount_cents: number;
          campaign_id: string;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          end_on?: string | null;
          frequency?: string;
          id?: string;
          notes?: string | null;
          pledger_name: string;
          start_on?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          campaign_id?: string;
          contact_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          end_on?: string | null;
          frequency?: string;
          id?: string;
          notes?: string | null;
          pledger_name?: string;
          start_on?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pledges_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pledges_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pledges_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pledges_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          address_line1: string | null;
          address_line2: string | null;
          address_normalized: string | null;
          affiliation: Database["public"]["Enums"]["affiliation_status"];
          archived_at: string | null;
          city: string | null;
          created_at: string;
          date_of_birth: string | null;
          email: string | null;
          facebook_url: string | null;
          first_name: string | null;
          home_address_line1: string | null;
          home_address_line2: string | null;
          home_address_normalized: string | null;
          home_city: string | null;
          home_household_id: string | null;
          home_postal_code: string | null;
          home_state: string | null;
          household_id: string | null;
          household_verified_at: string | null;
          household_verified_by: string | null;
          id: string;
          instagram_url: string | null;
          interests: string | null;
          is_suspended: boolean;
          last_name: string | null;
          linkedin_url: string | null;
          mailing_address_line1: string | null;
          mailing_address_line2: string | null;
          mailing_address_normalized: string | null;
          mailing_city: string | null;
          mailing_household_id: string | null;
          mailing_postal_code: string | null;
          mailing_prompt_dismissed_at: string | null;
          mailing_same_as_home: boolean | null;
          mailing_state: string | null;
          phone: string | null;
          photo_url: string | null;
          postal_code: string | null;
          primary_campus_id: string | null;
          share_address_in_directory: boolean;
          share_dob_in_directory: boolean;
          share_email_in_directory: boolean;
          share_phone_in_directory: boolean;
          share_socials_in_directory: boolean;
          small_group: string | null;
          sms_consent_at: string | null;
          sms_consent_source: string | null;
          sms_consent_text: string | null;
          staff_checkout_pin_hash: string | null;
          state: string | null;
          stripe_customer_id: string | null;
          sunday_school_program_id: string | null;
          suspended_at: string | null;
          tiktok_url: string | null;
          updated_at: string;
          website_url: string | null;
          x_url: string | null;
          youtube_url: string | null;
        };
        Insert: {
          address_line1?: string | null;
          address_line2?: string | null;
          address_normalized?: string | null;
          affiliation?: Database["public"]["Enums"]["affiliation_status"];
          archived_at?: string | null;
          city?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          email?: string | null;
          facebook_url?: string | null;
          first_name?: string | null;
          home_address_line1?: string | null;
          home_address_line2?: string | null;
          home_address_normalized?: string | null;
          home_city?: string | null;
          home_household_id?: string | null;
          home_postal_code?: string | null;
          home_state?: string | null;
          household_id?: string | null;
          household_verified_at?: string | null;
          household_verified_by?: string | null;
          id: string;
          instagram_url?: string | null;
          interests?: string | null;
          is_suspended?: boolean;
          last_name?: string | null;
          linkedin_url?: string | null;
          mailing_address_line1?: string | null;
          mailing_address_line2?: string | null;
          mailing_address_normalized?: string | null;
          mailing_city?: string | null;
          mailing_household_id?: string | null;
          mailing_postal_code?: string | null;
          mailing_prompt_dismissed_at?: string | null;
          mailing_same_as_home?: boolean | null;
          mailing_state?: string | null;
          phone?: string | null;
          photo_url?: string | null;
          postal_code?: string | null;
          primary_campus_id?: string | null;
          share_address_in_directory?: boolean;
          share_dob_in_directory?: boolean;
          share_email_in_directory?: boolean;
          share_phone_in_directory?: boolean;
          share_socials_in_directory?: boolean;
          small_group?: string | null;
          sms_consent_at?: string | null;
          sms_consent_source?: string | null;
          sms_consent_text?: string | null;
          staff_checkout_pin_hash?: string | null;
          state?: string | null;
          stripe_customer_id?: string | null;
          sunday_school_program_id?: string | null;
          suspended_at?: string | null;
          tiktok_url?: string | null;
          updated_at?: string;
          website_url?: string | null;
          x_url?: string | null;
          youtube_url?: string | null;
        };
        Update: {
          address_line1?: string | null;
          address_line2?: string | null;
          address_normalized?: string | null;
          affiliation?: Database["public"]["Enums"]["affiliation_status"];
          archived_at?: string | null;
          city?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          email?: string | null;
          facebook_url?: string | null;
          first_name?: string | null;
          home_address_line1?: string | null;
          home_address_line2?: string | null;
          home_address_normalized?: string | null;
          home_city?: string | null;
          home_household_id?: string | null;
          home_postal_code?: string | null;
          home_state?: string | null;
          household_id?: string | null;
          household_verified_at?: string | null;
          household_verified_by?: string | null;
          id?: string;
          instagram_url?: string | null;
          interests?: string | null;
          is_suspended?: boolean;
          last_name?: string | null;
          linkedin_url?: string | null;
          mailing_address_line1?: string | null;
          mailing_address_line2?: string | null;
          mailing_address_normalized?: string | null;
          mailing_city?: string | null;
          mailing_household_id?: string | null;
          mailing_postal_code?: string | null;
          mailing_prompt_dismissed_at?: string | null;
          mailing_same_as_home?: boolean | null;
          mailing_state?: string | null;
          phone?: string | null;
          photo_url?: string | null;
          postal_code?: string | null;
          primary_campus_id?: string | null;
          share_address_in_directory?: boolean;
          share_dob_in_directory?: boolean;
          share_email_in_directory?: boolean;
          share_phone_in_directory?: boolean;
          share_socials_in_directory?: boolean;
          small_group?: string | null;
          sms_consent_at?: string | null;
          sms_consent_source?: string | null;
          sms_consent_text?: string | null;
          staff_checkout_pin_hash?: string | null;
          state?: string | null;
          stripe_customer_id?: string | null;
          sunday_school_program_id?: string | null;
          suspended_at?: string | null;
          tiktok_url?: string | null;
          updated_at?: string;
          website_url?: string | null;
          x_url?: string | null;
          youtube_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_home_household_id_fkey";
            columns: ["home_household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_household_verified_by_fkey";
            columns: ["household_verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_mailing_household_id_fkey";
            columns: ["mailing_household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_primary_campus_id_fkey";
            columns: ["primary_campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      program_registrations: {
        Row: {
          created_at: string;
          program_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          program_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          program_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "program_registrations_program_id_fkey";
            columns: ["program_id"];
            isOneToOne: false;
            referencedRelation: "programs";
            referencedColumns: ["id"];
          },
        ];
      };
      programs: {
        Row: {
          audience: string | null;
          capacity: number | null;
          cost_cents: number | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          display_order: number;
          ends_on: string | null;
          gallery_urls: string[];
          id: string;
          is_active: boolean;
          is_ongoing: boolean;
          kind: Database["public"]["Enums"]["program_kind"];
          leader_email: string | null;
          leader_name: string | null;
          leader_phone: string | null;
          location: string | null;
          meets_duration_minutes: number | null;
          meets_recurrence: Database["public"]["Enums"]["event_recurrence"];
          meets_recurrence_count: number | null;
          meets_recurrence_until: string | null;
          meets_starts_at: string | null;
          photo_url: string | null;
          recurrence_rule: Json | null;
          recurring_schedule: string | null;
          schedule_note: string | null;
          starts_on: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          audience?: string | null;
          capacity?: number | null;
          cost_cents?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          display_order?: number;
          ends_on?: string | null;
          gallery_urls?: string[];
          id?: string;
          is_active?: boolean;
          is_ongoing?: boolean;
          kind: Database["public"]["Enums"]["program_kind"];
          leader_email?: string | null;
          leader_name?: string | null;
          leader_phone?: string | null;
          location?: string | null;
          meets_duration_minutes?: number | null;
          meets_recurrence?: Database["public"]["Enums"]["event_recurrence"];
          meets_recurrence_count?: number | null;
          meets_recurrence_until?: string | null;
          meets_starts_at?: string | null;
          photo_url?: string | null;
          recurrence_rule?: Json | null;
          recurring_schedule?: string | null;
          schedule_note?: string | null;
          starts_on?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          audience?: string | null;
          capacity?: number | null;
          cost_cents?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          display_order?: number;
          ends_on?: string | null;
          gallery_urls?: string[];
          id?: string;
          is_active?: boolean;
          is_ongoing?: boolean;
          kind?: Database["public"]["Enums"]["program_kind"];
          leader_email?: string | null;
          leader_name?: string | null;
          leader_phone?: string | null;
          location?: string | null;
          meets_duration_minutes?: number | null;
          meets_recurrence?: Database["public"]["Enums"]["event_recurrence"];
          meets_recurrence_count?: number | null;
          meets_recurrence_until?: string | null;
          meets_starts_at?: string | null;
          photo_url?: string | null;
          recurrence_rule?: Json | null;
          recurring_schedule?: string | null;
          schedule_note?: string | null;
          starts_on?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          last_seen_at: string;
          p256dh: string;
          person_id: string;
          user_agent: string | null;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          last_seen_at?: string;
          p256dh: string;
          person_id: string;
          user_agent?: string | null;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          last_seen_at?: string;
          p256dh?: string;
          person_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      qr_codes: {
        Row: {
          bg_color: string;
          created_at: string;
          created_by: string | null;
          ec_level: string;
          fg_color: string;
          id: string;
          is_archived: boolean;
          logo_url: string | null;
          name: string;
          payload: Json | null;
          slug: string | null;
          target: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          bg_color?: string;
          created_at?: string;
          created_by?: string | null;
          ec_level?: string;
          fg_color?: string;
          id?: string;
          is_archived?: boolean;
          logo_url?: string | null;
          name: string;
          payload?: Json | null;
          slug?: string | null;
          target: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          bg_color?: string;
          created_at?: string;
          created_by?: string | null;
          ec_level?: string;
          fg_color?: string;
          id?: string;
          is_archived?: boolean;
          logo_url?: string | null;
          name?: string;
          payload?: Json | null;
          slug?: string | null;
          target?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      qr_scans: {
        Row: {
          device_type: string | null;
          id: number;
          ip_hash: string | null;
          os: string | null;
          qr_code_id: string;
          referrer: string | null;
          scanned_at: string;
          user_agent: string | null;
        };
        Insert: {
          device_type?: string | null;
          id?: number;
          ip_hash?: string | null;
          os?: string | null;
          qr_code_id: string;
          referrer?: string | null;
          scanned_at?: string;
          user_agent?: string | null;
        };
        Update: {
          device_type?: string | null;
          id?: number;
          ip_hash?: string | null;
          os?: string | null;
          qr_code_id?: string;
          referrer?: string | null;
          scanned_at?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "qr_scans_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      restricted_pickups: {
        Row: {
          child_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          reason: string | null;
        };
        Insert: {
          child_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          reason?: string | null;
        };
        Update: {
          child_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "restricted_pickups_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "children";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "restricted_pickups_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "household_members";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduled_jobs: {
        Row: {
          attempts: number;
          completed_at: string | null;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          kind: string;
          last_error: string | null;
          last_result: Json | null;
          locked_at: string | null;
          locked_by: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          completed_at?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind: string;
          last_error?: string | null;
          last_result?: Json | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_at: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          completed_at?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind?: string;
          last_error?: string | null;
          last_result?: Json | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sermon_content: {
        Row: {
          blog_markdown: string | null;
          created_at: string;
          discussion_guide_markdown: string | null;
          error_message: string | null;
          generated_at: string | null;
          generation_status: Database["public"]["Enums"]["sermon_notes_status"];
          id: string;
          manually_edited: boolean;
          model_used: string | null;
          sermon_id: string;
          social_posts: NonNullable<Json>;
          transcript_source: string | null;
          updated_at: string;
        };
        Insert: {
          blog_markdown?: string | null;
          created_at?: string;
          discussion_guide_markdown?: string | null;
          error_message?: string | null;
          generated_at?: string | null;
          generation_status?: Database["public"]["Enums"]["sermon_notes_status"];
          id?: string;
          manually_edited?: boolean;
          model_used?: string | null;
          sermon_id: string;
          social_posts?: NonNullable<Json>;
          transcript_source?: string | null;
          updated_at?: string;
        };
        Update: {
          blog_markdown?: string | null;
          created_at?: string;
          discussion_guide_markdown?: string | null;
          error_message?: string | null;
          generated_at?: string | null;
          generation_status?: Database["public"]["Enums"]["sermon_notes_status"];
          id?: string;
          manually_edited?: boolean;
          model_used?: string | null;
          sermon_id?: string;
          social_posts?: NonNullable<Json>;
          transcript_source?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sermon_content_sermon_id_fkey";
            columns: ["sermon_id"];
            isOneToOne: true;
            referencedRelation: "sermons";
            referencedColumns: ["id"];
          },
        ];
      };
      sermon_notes: {
        Row: {
          application: string | null;
          created_at: string;
          discussion_questions: string[];
          error_message: string | null;
          generated_at: string | null;
          generation_status: Database["public"]["Enums"]["sermon_notes_status"];
          id: string;
          is_hidden: boolean;
          key_scriptures: string[];
          main_points: NonNullable<Json>;
          manually_edited: boolean;
          model_used: string | null;
          notes_markdown: string | null;
          reflection_prompts: string[];
          sermon_id: string;
          summary: string | null;
          theme: string | null;
          transcript: string | null;
          transcript_source: string | null;
          updated_at: string;
        };
        Insert: {
          application?: string | null;
          created_at?: string;
          discussion_questions?: string[];
          error_message?: string | null;
          generated_at?: string | null;
          generation_status?: Database["public"]["Enums"]["sermon_notes_status"];
          id?: string;
          is_hidden?: boolean;
          key_scriptures?: string[];
          main_points?: NonNullable<Json>;
          manually_edited?: boolean;
          model_used?: string | null;
          notes_markdown?: string | null;
          reflection_prompts?: string[];
          sermon_id: string;
          summary?: string | null;
          theme?: string | null;
          transcript?: string | null;
          transcript_source?: string | null;
          updated_at?: string;
        };
        Update: {
          application?: string | null;
          created_at?: string;
          discussion_questions?: string[];
          error_message?: string | null;
          generated_at?: string | null;
          generation_status?: Database["public"]["Enums"]["sermon_notes_status"];
          id?: string;
          is_hidden?: boolean;
          key_scriptures?: string[];
          main_points?: NonNullable<Json>;
          manually_edited?: boolean;
          model_used?: string | null;
          notes_markdown?: string | null;
          reflection_prompts?: string[];
          sermon_id?: string;
          summary?: string | null;
          theme?: string | null;
          transcript?: string | null;
          transcript_source?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sermon_notes_sermon_fk";
            columns: ["sermon_id"];
            isOneToOne: true;
            referencedRelation: "sermons";
            referencedColumns: ["id"];
          },
        ];
      };
      sermons: {
        Row: {
          auto_synced: boolean;
          created_at: string;
          display_order: number;
          id: string;
          is_featured: boolean;
          is_hidden: boolean;
          manually_edited: boolean;
          notes: string | null;
          pdf_url: string | null;
          preached_on: string | null;
          series: string | null;
          speaker: string | null;
          title: string;
          updated_at: string;
          youtube_video_id: string;
        };
        Insert: {
          auto_synced?: boolean;
          created_at?: string;
          display_order?: number;
          id?: string;
          is_featured?: boolean;
          is_hidden?: boolean;
          manually_edited?: boolean;
          notes?: string | null;
          pdf_url?: string | null;
          preached_on?: string | null;
          series?: string | null;
          speaker?: string | null;
          title?: string;
          updated_at?: string;
          youtube_video_id: string;
        };
        Update: {
          auto_synced?: boolean;
          created_at?: string;
          display_order?: number;
          id?: string;
          is_featured?: boolean;
          is_hidden?: boolean;
          manually_edited?: boolean;
          notes?: string | null;
          pdf_url?: string | null;
          preached_on?: string | null;
          series?: string | null;
          speaker?: string | null;
          title?: string;
          updated_at?: string;
          youtube_video_id?: string;
        };
        Relationships: [];
      };
      service_assignments: {
        Row: {
          created_at: string;
          decline_reason: string | null;
          id: string;
          notified_at: string | null;
          person_id: string;
          plan_id: string;
          position_id: string;
          reminded_at: string | null;
          responded_at: string | null;
          scheduled_by: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          decline_reason?: string | null;
          id?: string;
          notified_at?: string | null;
          person_id: string;
          plan_id: string;
          position_id: string;
          reminded_at?: string | null;
          responded_at?: string | null;
          scheduled_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          decline_reason?: string | null;
          id?: string;
          notified_at?: string | null;
          person_id?: string;
          plan_id?: string;
          position_id?: string;
          reminded_at?: string | null;
          responded_at?: string | null;
          scheduled_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_assignments_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_assignments_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "service_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_assignments_position_id_fkey";
            columns: ["position_id"];
            isOneToOne: false;
            referencedRelation: "service_positions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_assignments_scheduled_by_fkey";
            columns: ["scheduled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      service_attendance: {
        Row: {
          adults: number;
          campus_id: string | null;
          children: number;
          children_from_checkin: boolean;
          created_at: string;
          id: string;
          notes: string | null;
          online: number;
          recorded_by: string | null;
          service_date: string;
          service_name: string;
          updated_at: string;
          youth: number;
        };
        Insert: {
          adults?: number;
          campus_id?: string | null;
          children?: number;
          children_from_checkin?: boolean;
          created_at?: string;
          id?: string;
          notes?: string | null;
          online?: number;
          recorded_by?: string | null;
          service_date: string;
          service_name?: string;
          updated_at?: string;
          youth?: number;
        };
        Update: {
          adults?: number;
          campus_id?: string | null;
          children?: number;
          children_from_checkin?: boolean;
          created_at?: string;
          id?: string;
          notes?: string | null;
          online?: number;
          recorded_by?: string | null;
          service_date?: string;
          service_name?: string;
          updated_at?: string;
          youth?: number;
        };
        Relationships: [
          {
            foreignKeyName: "service_attendance_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_attendance_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      service_plan_items: {
        Row: {
          arrangement_id: string | null;
          created_at: string;
          duration_seconds: number;
          id: string;
          item_type: string;
          plan_id: string;
          private_notes: string | null;
          public_notes: string | null;
          song_key: string | null;
          sort_order: number;
          title: string;
          updated_at: string;
        };
        Insert: {
          arrangement_id?: string | null;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          item_type?: string;
          plan_id: string;
          private_notes?: string | null;
          public_notes?: string | null;
          song_key?: string | null;
          sort_order?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          arrangement_id?: string | null;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          item_type?: string;
          plan_id?: string;
          private_notes?: string | null;
          public_notes?: string | null;
          song_key?: string | null;
          sort_order?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_plan_items_arrangement_id_fkey";
            columns: ["arrangement_id"];
            isOneToOne: false;
            referencedRelation: "song_arrangements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_plan_items_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "service_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      service_plans: {
        Row: {
          campus_id: string | null;
          created_at: string;
          created_by: string | null;
          event_id: string | null;
          id: string;
          is_template: boolean;
          notes: string | null;
          service_date: string | null;
          service_type_id: string | null;
          starts_at: string | null;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          event_id?: string | null;
          id?: string;
          is_template?: boolean;
          notes?: string | null;
          service_date?: string | null;
          service_type_id?: string | null;
          starts_at?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          event_id?: string | null;
          id?: string;
          is_template?: boolean;
          notes?: string | null;
          service_date?: string | null;
          service_type_id?: string | null;
          starts_at?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_plans_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_plans_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_plans_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_plans_service_type_id_fkey";
            columns: ["service_type_id"];
            isOneToOne: false;
            referencedRelation: "service_types";
            referencedColumns: ["id"];
          },
        ];
      };
      service_positions: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          team_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          team_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          team_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_positions_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "service_teams";
            referencedColumns: ["id"];
          },
        ];
      };
      service_team_members: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          person_id: string;
          role: string;
          team_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          person_id: string;
          role?: string;
          team_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          person_id?: string;
          role?: string;
          team_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_team_members_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_team_members_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "service_teams";
            referencedColumns: ["id"];
          },
        ];
      };
      service_teams: {
        Row: {
          campus_id: string | null;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          campus_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_teams_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      service_type_positions: {
        Row: {
          id: string;
          position_id: string;
          quantity: number;
          service_type_id: string;
        };
        Insert: {
          id?: string;
          position_id: string;
          quantity?: number;
          service_type_id: string;
        };
        Update: {
          id?: string;
          position_id?: string;
          quantity?: number;
          service_type_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_type_positions_position_id_fkey";
            columns: ["position_id"];
            isOneToOne: false;
            referencedRelation: "service_positions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_type_positions_service_type_id_fkey";
            columns: ["service_type_id"];
            isOneToOne: false;
            referencedRelation: "service_types";
            referencedColumns: ["id"];
          },
        ];
      };
      service_types: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      sms_messages: {
        Row: {
          body: string;
          contact_id: string | null;
          created_at: string;
          direction: string;
          error_message: string | null;
          from_phone: string | null;
          id: string;
          profile_id: string | null;
          read_at: string | null;
          sent_by: string | null;
          status: string;
          to_name: string | null;
          to_phone: string;
          twilio_sid: string | null;
        };
        Insert: {
          body: string;
          contact_id?: string | null;
          created_at?: string;
          direction?: string;
          error_message?: string | null;
          from_phone?: string | null;
          id?: string;
          profile_id?: string | null;
          read_at?: string | null;
          sent_by?: string | null;
          status: string;
          to_name?: string | null;
          to_phone: string;
          twilio_sid?: string | null;
        };
        Update: {
          body?: string;
          contact_id?: string | null;
          created_at?: string;
          direction?: string;
          error_message?: string | null;
          from_phone?: string | null;
          id?: string;
          profile_id?: string | null;
          read_at?: string | null;
          sent_by?: string | null;
          status?: string;
          to_name?: string | null;
          to_phone?: string;
          twilio_sid?: string | null;
        };
        Relationships: [];
      };
      song_arrangements: {
        Row: {
          created_at: string;
          id: string;
          is_default: boolean;
          length_seconds: number | null;
          meter: string | null;
          name: string;
          notes: string | null;
          sequence: NonNullable<Json>;
          song_id: string;
          song_key: string | null;
          tempo_bpm: number | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          length_seconds?: number | null;
          meter?: string | null;
          name?: string;
          notes?: string | null;
          sequence?: NonNullable<Json>;
          song_id: string;
          song_key?: string | null;
          tempo_bpm?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          length_seconds?: number | null;
          meter?: string | null;
          name?: string;
          notes?: string | null;
          sequence?: NonNullable<Json>;
          song_id?: string;
          song_key?: string | null;
          tempo_bpm?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "song_arrangements_song_id_fkey";
            columns: ["song_id"];
            isOneToOne: false;
            referencedRelation: "songs";
            referencedColumns: ["id"];
          },
        ];
      };
      song_attachments: {
        Row: {
          arrangement_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: string;
          mime_type: string | null;
          size_bytes: number | null;
          song_id: string;
          song_key: string | null;
          storage_path: string;
          title: string;
        };
        Insert: {
          arrangement_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          size_bytes?: number | null;
          song_id: string;
          song_key?: string | null;
          storage_path: string;
          title: string;
        };
        Update: {
          arrangement_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          size_bytes?: number | null;
          song_id?: string;
          song_key?: string | null;
          storage_path?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "song_attachments_arrangement_id_fkey";
            columns: ["arrangement_id"];
            isOneToOne: false;
            referencedRelation: "song_arrangements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "song_attachments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "song_attachments_song_id_fkey";
            columns: ["song_id"];
            isOneToOne: false;
            referencedRelation: "songs";
            referencedColumns: ["id"];
          },
        ];
      };
      songs: {
        Row: {
          alternate_titles: string[];
          author: string | null;
          ccli_number: string | null;
          copyright_holder: string | null;
          copyright_year: number | null;
          created_at: string;
          created_by: string | null;
          default_key: string | null;
          id: string;
          is_active: boolean;
          meter: string | null;
          notes: string | null;
          publisher: string | null;
          tempo_bpm: number | null;
          themes: string[];
          title: string;
          updated_at: string;
        };
        Insert: {
          alternate_titles?: string[];
          author?: string | null;
          ccli_number?: string | null;
          copyright_holder?: string | null;
          copyright_year?: number | null;
          created_at?: string;
          created_by?: string | null;
          default_key?: string | null;
          id?: string;
          is_active?: boolean;
          meter?: string | null;
          notes?: string | null;
          publisher?: string | null;
          tempo_bpm?: number | null;
          themes?: string[];
          title: string;
          updated_at?: string;
        };
        Update: {
          alternate_titles?: string[];
          author?: string | null;
          ccli_number?: string | null;
          copyright_holder?: string | null;
          copyright_year?: number | null;
          created_at?: string;
          created_by?: string | null;
          default_key?: string | null;
          id?: string;
          is_active?: boolean;
          meter?: string | null;
          notes?: string | null;
          publisher?: string | null;
          tempo_bpm?: number | null;
          themes?: string[];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "songs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_campuses: {
        Row: {
          campus_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          campus_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          campus_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_campuses_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      suppressed_emails: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          metadata: Json | null;
          reason: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          metadata?: Json | null;
          reason: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          metadata?: Json | null;
          reason?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          color: string | null;
          created_at: string;
          id: string;
          name: string;
        };
        Insert: {
          color?: string | null;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          color?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      volunteer_opportunities: {
        Row: {
          campus_id: string | null;
          capacity: number | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          location: string | null;
          program_id: string | null;
          recurrence_rule: Json | null;
          requires_background_check: boolean;
          role: string | null;
          starts_at: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          location?: string | null;
          program_id?: string | null;
          recurrence_rule?: Json | null;
          requires_background_check?: boolean;
          role?: string | null;
          starts_at: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          campus_id?: string | null;
          capacity?: number | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          location?: string | null;
          program_id?: string | null;
          recurrence_rule?: Json | null;
          requires_background_check?: boolean;
          role?: string | null;
          starts_at?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "volunteer_opportunities_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "volunteer_opportunities_program_id_fkey";
            columns: ["program_id"];
            isOneToOne: false;
            referencedRelation: "programs";
            referencedColumns: ["id"];
          },
        ];
      };
      volunteer_signups: {
        Row: {
          created_at: string;
          email: string | null;
          id: string;
          name: string;
          notes: string | null;
          opportunity_id: string;
          phone: string | null;
          reminder_sent_at: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          id?: string;
          name: string;
          notes?: string | null;
          opportunity_id: string;
          phone?: string | null;
          reminder_sent_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          id?: string;
          name?: string;
          notes?: string | null;
          opportunity_id?: string;
          phone?: string | null;
          reminder_sent_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "volunteer_signups_opportunity_id_fkey";
            columns: ["opportunity_id"];
            isOneToOne: false;
            referencedRelation: "volunteer_opportunities";
            referencedColumns: ["id"];
          },
        ];
      };
      workflow_cards: {
        Row: {
          assignee_notified_at: string | null;
          assignee_role: string | null;
          assignee_user_id: string | null;
          completed_at: string | null;
          contact_id: string;
          created_at: string;
          current_step_id: string | null;
          due_at: string | null;
          history: NonNullable<Json>;
          id: string;
          notes: string | null;
          overdue_notified_at: string | null;
          snoozed_until: string | null;
          source: string | null;
          status: string;
          updated_at: string;
          workflow_id: string;
        };
        Insert: {
          assignee_notified_at?: string | null;
          assignee_role?: string | null;
          assignee_user_id?: string | null;
          completed_at?: string | null;
          contact_id: string;
          created_at?: string;
          current_step_id?: string | null;
          due_at?: string | null;
          history?: NonNullable<Json>;
          id?: string;
          notes?: string | null;
          overdue_notified_at?: string | null;
          snoozed_until?: string | null;
          source?: string | null;
          status?: string;
          updated_at?: string;
          workflow_id: string;
        };
        Update: {
          assignee_notified_at?: string | null;
          assignee_role?: string | null;
          assignee_user_id?: string | null;
          completed_at?: string | null;
          contact_id?: string;
          created_at?: string;
          current_step_id?: string | null;
          due_at?: string | null;
          history?: NonNullable<Json>;
          id?: string;
          notes?: string | null;
          overdue_notified_at?: string | null;
          snoozed_until?: string | null;
          source?: string | null;
          status?: string;
          updated_at?: string;
          workflow_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflow_cards_assignee_user_id_fkey";
            columns: ["assignee_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_cards_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_cards_current_step_id_fkey";
            columns: ["current_step_id"];
            isOneToOne: false;
            referencedRelation: "workflow_steps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_cards_workflow_id_fkey";
            columns: ["workflow_id"];
            isOneToOne: false;
            referencedRelation: "workflows";
            referencedColumns: ["id"];
          },
        ];
      };
      workflow_steps: {
        Row: {
          assignee_role: string | null;
          assignee_user_id: string | null;
          created_at: string;
          due_after_days: number;
          id: string;
          instructions: string | null;
          name: string;
          sort_order: number;
          workflow_id: string;
        };
        Insert: {
          assignee_role?: string | null;
          assignee_user_id?: string | null;
          created_at?: string;
          due_after_days?: number;
          id?: string;
          instructions?: string | null;
          name: string;
          sort_order?: number;
          workflow_id: string;
        };
        Update: {
          assignee_role?: string | null;
          assignee_user_id?: string | null;
          created_at?: string;
          due_after_days?: number;
          id?: string;
          instructions?: string | null;
          name?: string;
          sort_order?: number;
          workflow_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflow_steps_assignee_user_id_fkey";
            columns: ["assignee_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflow_steps_workflow_id_fkey";
            columns: ["workflow_id"];
            isOneToOne: false;
            referencedRelation: "workflows";
            referencedColumns: ["id"];
          },
        ];
      };
      workflows: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          name: string;
          trigger_form_id: string | null;
          trigger_type: string;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          trigger_form_id?: string | null;
          trigger_type?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          trigger_form_id?: string | null;
          trigger_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workflows_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workflows_trigger_form_id_fkey";
            columns: ["trigger_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      children: {
        Row: {
          active: boolean | null;
          allergies: string | null;
          created_at: string | null;
          created_by: string | null;
          date_of_birth: string | null;
          first_name: string | null;
          gender: string | null;
          household_id: string | null;
          id: string | null;
          last_name: string | null;
          medical_notes: string | null;
          photo_url: string | null;
          special_notes: string | null;
          updated_at: string | null;
        };
        Insert: {
          active?: boolean | null;
          allergies?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          date_of_birth?: string | null;
          first_name?: string | null;
          gender?: string | null;
          household_id?: string | null;
          id?: string | null;
          last_name?: string | null;
          medical_notes?: string | null;
          photo_url?: string | null;
          special_notes?: string | null;
          updated_at?: string | null;
        };
        Update: {
          active?: boolean | null;
          allergies?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          date_of_birth?: string | null;
          first_name?: string | null;
          gender?: string | null;
          household_id?: string | null;
          id?: string | null;
          last_name?: string | null;
          medical_notes?: string | null;
          photo_url?: string | null;
          special_notes?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      facility_availability: {
        Row: {
          ends_at: string | null;
          facility_id: string | null;
          id: string | null;
          starts_at: string | null;
        };
        Insert: {
          ends_at?: string | null;
          facility_id?: string | null;
          id?: string | null;
          starts_at?: string | null;
        };
        Update: {
          ends_at?: string | null;
          facility_id?: string | null;
          id?: string | null;
          starts_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "facility_reservations_facility_id_fkey";
            columns: ["facility_id"];
            isOneToOne: false;
            referencedRelation: "facilities";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      applied_migration_count: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      attach_background_check_consent: {
        Args: { _submission_id: string; _token: string };
        Returns: boolean;
      };
      background_check_effective_status: {
        Args: { _expires_on: string; _status: string; _today?: string };
        Returns: string;
      };
      background_check_status_for: {
        Args: { _email: string; _user_id: string };
        Returns: string;
      };
      campaign_progress: {
        Args: { _campaign_ids: string[] };
        Returns: {
          campaign_id: string;
          gift_count: number;
          pledge_count: number;
          pledged_cents: number;
          raised_cents: number;
        }[];
      };
      can_edit_content: { Args: { _user_id: string }; Returns: boolean };
      can_see_campus: {
        Args: { _campus_id: string; _uid: string };
        Returns: boolean;
      };
      can_view_announcement: {
        Args: { _id: string; _uid: string };
        Returns: boolean;
      };
      claim_event_hold: {
        Args: {
          _amount_cents: number;
          _created_by?: string;
          _event_id: string;
          _expires_at: string;
          _hold_id?: string;
          _payload: Json;
          _quantity: number;
          _settings_id: string;
          _stripe_checkout_session_id?: string;
          _ticket_type_id?: string;
        };
        Returns: {
          hold_id: string;
          outcome: string;
        }[];
      };
      claim_free_registration_seat: {
        Args: {
          _quantity: number;
          _settings_id: string;
          _waitlist_enabled: boolean;
        };
        Returns: {
          outcome: string;
          waitlist_position: number;
        }[];
      };
      claim_owner_access: { Args: Record<PropertyKey, never>; Returns: Json };
      claim_owner_access_for: { Args: { _user_id: string }; Returns: Json };
      claim_scheduled_jobs: {
        Args: { _limit: number; _worker: string };
        Returns: {
          attempts: number;
          completed_at: string | null;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          kind: string;
          last_error: string | null;
          last_result: Json | null;
          locked_at: string | null;
          locked_by: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_at: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "scheduled_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      contact_id_for_profile: { Args: { _profile_id: string }; Returns: string };
      current_household_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      custom_field_entity: { Args: { _definition_id: string }; Returns: string };
      custom_field_entity_is_mine: {
        Args: { _entity: string; _entity_id: string; _uid: string };
        Returns: boolean;
      };
      custom_field_visibility: {
        Args: { _definition_id: string };
        Returns: string;
      };
      delete_email: {
        Args: { message_id: number; queue_name: string };
        Returns: boolean;
      };
      email_queue_depths: {
        Args: Record<PropertyKey, never>;
        Returns: {
          depth: number;
          queue_name: string;
        }[];
      };
      email_worker_cron_status: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      enqueue_email: {
        Args: { payload: Json; queue_name: string };
        Returns: number;
      };
      ensure_email_worker_cron: {
        Args: { worker_token: string; worker_url: string };
        Returns: Json;
      };
      event_seats_taken: { Args: { _settings_id: string }; Returns: number };
      format_address_display: {
        Args: {
          _city: string;
          _line1: string;
          _line2: string;
          _postal: string;
          _state: string;
        };
        Returns: string;
      };
      get_program_roster: {
        Args: { _program_id: string };
        Returns: {
          first_name: string;
          last_initial: string;
        }[];
      };
      get_sunday_school_roster: {
        Args: { _program_id: string };
        Returns: {
          first_name: string;
          last_initial: string;
        }[];
      };
      get_volunteer_roster: {
        Args: { _opp_id: string };
        Returns: {
          first_name: string;
          last_initial: string;
        }[];
      };
      get_volunteer_signup_counts: {
        Args: { _opp_ids: string[] };
        Returns: {
          opportunity_id: string;
          signup_count: number;
        }[];
      };
      group_announcement_is_well_formed: {
        Args: {
          _audience_group_ids: string[];
          _audience_roles: string[];
          _audience_type: string;
          _group_id: string;
        };
        Returns: boolean;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      household_has_children: {
        Args: { _household_id: string };
        Returns: boolean;
      };
      is_assigned_to_plan: {
        Args: { _plan_id: string; _uid: string };
        Returns: boolean;
      };
      is_campus_restricted: { Args: { _uid: string }; Returns: boolean };
      is_certified_member: { Args: { _uid: string }; Returns: boolean };
      is_editable_setting_key: { Args: { _key: string }; Returns: boolean };
      is_feature_flag_key: { Args: { _key: string }; Returns: boolean };
      is_group_leader: {
        Args: { _group_id: string; _uid: string };
        Returns: boolean;
      };
      is_group_member: {
        Args: { _group_id: string; _uid: string };
        Returns: boolean;
      };
      is_on_any_service_team: { Args: { _uid: string }; Returns: boolean };
      is_secret_setting_key: { Args: { _key: string }; Returns: boolean };
      is_service_team_leader: {
        Args: { _team_id: string; _uid: string };
        Returns: boolean;
      };
      is_staff: { Args: { _user_id: string }; Returns: boolean };
      is_superadmin: { Args: { _uid: string }; Returns: boolean };
      leads_any_service_team: { Args: { _uid: string }; Returns: boolean };
      leads_position_team: {
        Args: { _position_id: string; _uid: string };
        Returns: boolean;
      };
      move_to_dlq: {
        Args: {
          dlq_name: string;
          message_id: number;
          payload: Json;
          source_queue: string;
        };
        Returns: number;
      };
      my_background_check_request: {
        Args: Record<PropertyKey, never>;
        Returns: {
          consent_slug: string;
          consent_token: string;
          requested_at: string;
          status: string;
        }[];
      };
      my_background_check_status: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      normalize_address: {
        Args: { _city: string; _line1: string; _postal: string; _state: string };
        Returns: string;
      };
      normalize_state: { Args: { _state: string }; Returns: string };
      owner_unclaimed: { Args: Record<PropertyKey, never>; Returns: boolean };
      purge_released_event_holds: {
        Args: { _older_than_days?: number };
        Returns: number;
      };
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number };
        Returns: {
          message: Json;
          msg_id: number;
          read_ct: number;
        }[];
      };
      recompute_household_label: {
        Args: { p_household: string };
        Returns: undefined;
      };
      release_stale_event_holds: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      revoke_household_membership: {
        Args: { _profile_id: string };
        Returns: undefined;
      };
      song_is_on_my_plan: {
        Args: { _song_id: string; _uid: string };
        Returns: boolean;
      };
      unanswered_sms_count: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      upsert_contact_from_source: {
        Args: {
          _address?: string;
          _contact_type?: Database["public"]["Enums"]["contact_type"];
          _email: string;
          _first_name: string;
          _last_name: string;
          _notes?: string;
          _phone: string;
          _source: string;
          _user_id?: string;
        };
        Returns: string;
      };
      verify_household_membership: {
        Args: { _profile_id: string };
        Returns: undefined;
      };
      workflow_start_cards: {
        Args: { _contact_id: string; _form_id?: string; _trigger: string };
        Returns: number;
      };
    };
    Enums: {
      affiliation_status:
        | "visitor"
        | "attendee"
        | "interested"
        | "member_pending"
        | "member"
        | "declined";
      app_role: "admin" | "leader" | "member" | "superadmin" | "editor";
      assistance_kind: "prayer" | "financial" | "resource";
      assistance_status: "open" | "in_progress" | "closed";
      contact_type: "member" | "visitor" | "guest";
      event_recurrence: "none" | "daily" | "weekly" | "monthly_nth_weekday";
      person_category:
        | "leadership"
        | "trustees"
        | "staff"
        | "church_council"
        | "finance_committee"
        | "parish_relations_committee";
      program_kind: "mission" | "ministry" | "sunday_school";
      rental_request_status: "new" | "reviewed" | "approved" | "declined";
      reservation_source: "admin" | "public_request";
      reservation_status: "pending" | "approved" | "declined" | "cancelled";
      sermon_notes_status: "pending" | "processing" | "ready" | "failed";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      affiliation_status: [
        "visitor",
        "attendee",
        "interested",
        "member_pending",
        "member",
        "declined",
      ],
      app_role: ["admin", "leader", "member", "superadmin", "editor"],
      assistance_kind: ["prayer", "financial", "resource"],
      assistance_status: ["open", "in_progress", "closed"],
      contact_type: ["member", "visitor", "guest"],
      event_recurrence: ["none", "daily", "weekly", "monthly_nth_weekday"],
      person_category: [
        "leadership",
        "trustees",
        "staff",
        "church_council",
        "finance_committee",
        "parish_relations_committee",
      ],
      program_kind: ["mission", "ministry", "sunday_school"],
      rental_request_status: ["new", "reviewed", "approved", "declined"],
      reservation_source: ["admin", "public_request"],
      reservation_status: ["pending", "approved", "declined", "cancelled"],
      sermon_notes_status: ["pending", "processing", "ready", "failed"],
    },
  },
} as const;
