
using CardSnap.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CardSnap.Api.Data;

public class CardSnapDbContext : DbContext
{
    public CardSnapDbContext(
        DbContextOptions<CardSnapDbContext> options)
        : base(options)
    {
    }

    public DbSet<Contact> Contacts => Set<Contact>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Contact>(entity =>
        {
            entity.ToTable("contacts");

            entity.HasKey(c => c.Id);

            entity.Property(c => c.Id).HasColumnName("id");
            entity.Property(c => c.Name).HasColumnName("name");
            entity.Property(c => c.Company).HasColumnName("company");
            entity.Property(c => c.Designation).HasColumnName("job_title");
            entity.Property(c => c.Email).HasColumnName("email");
            entity.Property(c => c.Phone).HasColumnName("phone");
            entity.Property(c => c.Website).HasColumnName("website");
            entity.Property(c => c.Address).HasColumnName("address");
            entity.Property(c => c.Notes).HasColumnName("notes");
            entity.Property(c => c.RawOcrText).HasColumnName("raw_ocr_text");
            entity.Property(c => c.CreatedAt).HasColumnName("created_at");
            entity.Property(c => c.UpdatedAt).HasColumnName("updated_at");
        });
    }
}
